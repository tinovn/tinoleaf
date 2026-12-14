package feature_test

import (
	"fmt"
	"strings"
	"testing"

	json "encoding/json/v2"

	"go.laravel.com/laraveltest"

	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

// Reverse-proxy behavior in production: only 127.0.0.1 is trusted as a proxy, so login rate limits
// count the visitor's real IP from X-Forwarded-For when proxied by local nginx, spoofed
// X-Forwarded-* headers from other peers are ignored, and X-Forwarded-Proto: https enables HTTPS
// URLs and Secure/SameSite=Lax cookies.

func TestLoginCountersUseForwardedIPFromTrustedLocalProxy(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)

	proxy := c.WithIP("127.0.0.1")
	visitor := proxy.WithHeader("X-Forwarded-For", "203.0.113.7")

	// Five failed logins from visitor 203.0.113.7 through trusted local proxy 127.0.0.1 hit the
	// account-and-IP limit (5 / 15 min) for 203.0.113.7.
	for range 5 {
		visitor.PostJSON("/admin/_login", map[string]any{
			"email": boss.Email, "password": "wrong password",
		}).AssertStatus(422)
	}
	visitor.PostJSON("/admin/_login", map[string]any{
		"email": boss.Email, "password": "password",
	}).AssertTooManyRequests().AssertHeaderPresent("Retry-After")

	// Another visitor behind the same 127.0.0.1 proxy is NOT locked out.
	other := c.NewBrowser().WithIP("127.0.0.1").WithHeader("X-Forwarded-For", "198.51.100.9")
	other.PostJSON("/admin/_login", map[string]any{
		"email": boss.Email, "password": "password",
	}).AssertNoContent()

	// The per-IP limit (20 / 15 min) also tracks the forwarded visitor IP rather than 127.0.0.1.
	burst := proxy.WithHeader("X-Forwarded-For", "203.0.113.20")
	for i := range 20 {
		burst.PostJSON("/admin/_login", map[string]any{
			"email": fmt.Sprintf("guest%d@example.com", i), "password": "wrong",
		}).AssertStatus(422)
	}
	burst.PostJSON("/admin/_login", map[string]any{
		"email": "guest20@example.com", "password": "wrong",
	}).AssertTooManyRequests()

	proxy.WithHeader("X-Forwarded-For", "203.0.113.21").PostJSON("/admin/_login", map[string]any{
		"email": "guest20@example.com", "password": "wrong",
	}).AssertStatus(422)
}

func TestSpoofedForwardedForFromUntrustedPeerIsIgnored(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)

	// A direct client at 198.51.100.50 rotates spoofed X-Forwarded-For values; because it is not
	// 127.0.0.1, the proxy headers are stripped and all attempts count against 198.51.100.50.
	untrusted := c.WithIP("198.51.100.50")
	for i := 1; i <= 5; i++ {
		untrusted.WithHeader("X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i)).
			PostJSON("/admin/_login", map[string]any{
				"email": boss.Email, "password": "wrong password",
			}).AssertStatus(422)
	}
	untrusted.WithHeader("X-Forwarded-For", "203.0.113.99").
		PostJSON("/admin/_login", map[string]any{
			"email": boss.Email, "password": "password",
		}).AssertTooManyRequests()

	// The spoofed address 203.0.113.1 was never charged when arriving from the real proxy.
	c.NewBrowser().WithIP("127.0.0.1").WithHeader("X-Forwarded-For", "203.0.113.1").
		PostJSON("/admin/_login", map[string]any{
			"email": boss.Email, "password": "password",
		}).AssertNoContent()
}

func TestProductionProxyHandlesHTTPSCookiesHostsAndCSRF(t *testing.T) {
	c := tests.New(t, laraveltest.Env(map[string]string{
		"APP_NAME":          "Shop",
		"APP_ENV":           "production",
		"APP_DEBUG":         "false",
		"APP_URL":           "https://go.tinoleaf.tino.page",
		"SESSION_SAME_SITE": "lax",
	}))
	boss := admin(c)

	// Local nginx sends plain HTTP to 127.0.0.1 with X-Forwarded-Proto: https.
	proxied := c.WithIP("127.0.0.1").
		WithHeader("Host", "go.tinoleaf.tino.page").
		WithHeader("X-Forwarded-For", "203.0.113.7").
		WithHeader("X-Forwarded-Proto", "https")

	loginPage := proxied.Get("http://go.tinoleaf.tino.page/admin/login").AssertOK()
	if !loginPage.Request.IsSecure() {
		t.Fatalf("expected proxied request with X-Forwarded-Proto: https to be secure")
	}
	if got := loginPage.Request.IP(); got != "203.0.113.7" {
		t.Fatalf("Request.IP() = %q, want 203.0.113.7", got)
	}

	cookies := loginPage.Header.Values("Set-Cookie")
	var sawSession, sawXSRF bool
	for _, raw := range cookies {
		if strings.HasPrefix(raw, "shop_session=") {
			sawSession = true
		}
		if strings.HasPrefix(raw, "XSRF-TOKEN=") {
			sawXSRF = true
		}
		lower := strings.ToLower(raw)
		if !strings.Contains(lower, "secure") {
			t.Errorf("cookie missing Secure: %s", raw)
		}
		if !strings.Contains(lower, "samesite=lax") {
			t.Errorf("cookie missing SameSite=Lax: %s", raw)
		}
	}
	if !sawSession || !sawXSRF {
		t.Fatalf("expected shop_session and XSRF-TOKEN cookies, got %v", cookies)
	}

	// Pagination URLs generated behind the trusted proxy use https:// from X-Forwarded-Proto.
	rows := proxied.ActingAs(&boss).GetJSON("http://go.tinoleaf.tino.page/admin/_rows/products").AssertOK()
	var page struct {
		FirstPageURL string `json:"first_page_url"`
	}
	if err := json.Unmarshal([]byte(rows.Body), &page, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(page.FirstPageURL, "https://go.tinoleaf.tino.page/admin/_rows/products") {
		t.Fatalf("expected https pagination URL, got %q", page.FirstPageURL)
	}

	// An untrusted peer's X-Forwarded-Proto: https is stripped, keeping http:// and IsSecure() == false.
	untrusted := c.NewBrowser().WithIP("198.51.100.50").
		WithHeader("Host", "go.tinoleaf.tino.page").
		WithHeader("X-Forwarded-Proto", "https")
	untrustedRows := untrusted.ActingAs(&boss).GetJSON("http://go.tinoleaf.tino.page/admin/_rows/products").AssertOK()
	if untrustedRows.Request.IsSecure() {
		t.Fatalf("expected untrusted X-Forwarded-Proto to be ignored")
	}
	var untrustedPage struct {
		FirstPageURL string `json:"first_page_url"`
	}
	if err := json.Unmarshal([]byte(untrustedRows.Body), &untrustedPage, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(untrustedPage.FirstPageURL, "http://go.tinoleaf.tino.page/admin/_rows/products") {
		t.Fatalf("expected http pagination URL for untrusted peer, got %q", untrustedPage.FirstPageURL)
	}

	// Cross-site request without CSRF token is rejected with 403 + X-CSRF-Error.
	proxied.WithHeader("Sec-Fetch-Site", "cross-site").
		PostJSON("http://go.tinoleaf.tino.page/admin/_login", map[string]any{
			"email": boss.Email, "password": "password",
		}).AssertForbidden().AssertHeader("X-Csrf-Error", "token-mismatch")

	// TrustHosts in production rejects an untrusted Host header.
	c.NewBrowser().WithIP("127.0.0.1").
		WithHeader("Host", "evil.example").
		WithHeader("X-Forwarded-Proto", "https").
		Get("http://evil.example/admin/login").AssertStatus(400)
}
