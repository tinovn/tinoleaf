package feature_test

import (
	json "encoding/json/v2"
	"fmt"
	"html"
	"net/url"
	"regexp"
	"strings"
	"testing"

	"go.laravel.com/laraveltest"

	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

// Reverse-proxy and subpath behavior in production (https://tinoleaf.tino.page/go/admin): only
// 127.0.0.1 is trusted as a proxy, login rate limits count the visitor's real IP from
// X-Forwarded-For, spoofed X-Forwarded-* headers from other peers are ignored, the HTML shell
// emits /go/vendor/tinoleaf/... while the app still serves /vendor/tinoleaf/..., cookies carry
// Path=/go, Secure, SameSite=Lax and tinoleaf_go_session, and X-Forwarded-Proto: https drives
// HTTPS pagination URLs and CSRF checks.

func productionSubpathEnv() laraveltest.Option {
	return laraveltest.Env(map[string]string{
		"APP_NAME":              "Shop",
		"APP_ENV":               "production",
		"APP_DEBUG":             "false",
		"APP_URL":               "https://tinoleaf.tino.page",
		"ADMIN_PATH":            "/go/admin",
		"ASSET_PREFIX":          "/go",
		"SESSION_PATH":          "/go",
		"SESSION_COOKIE":        "tinoleaf_go_session",
		"SESSION_SECURE_COOKIE": "true",
		"SESSION_SAME_SITE":     "lax",
	})
}

var dataBootPattern = regexp.MustCompile(`<div id="tinoleaf" data-boot="([^"]*)"></div>`)

func assertSubpathCookies(t *testing.T, cookies []string, sessionCookie, wantPath string) string {
	t.Helper()
	var sawSession bool
	var xsrfValue string
	wantPathAttr := "path=" + strings.ToLower(wantPath)
	sessionPrefix := sessionCookie + "="
	for _, raw := range cookies {
		if strings.HasPrefix(raw, sessionPrefix) {
			sawSession = true
		}
		if rest, ok := strings.CutPrefix(raw, "XSRF-TOKEN="); ok {
			if value, _, found := strings.Cut(rest, ";"); found {
				xsrfValue = value
			} else {
				xsrfValue = rest
			}
		}
		parts := strings.Split(raw, ";")
		var hasSecure, hasSameSiteLax, hasPath bool
		for _, attr := range parts[1:] {
			switch strings.ToLower(strings.TrimSpace(attr)) {
			case "secure":
				hasSecure = true
			case "samesite=lax":
				hasSameSiteLax = true
			case wantPathAttr:
				hasPath = true
			}
		}
		if !hasSecure {
			t.Errorf("cookie missing Secure: %s", raw)
		}
		if !hasSameSiteLax {
			t.Errorf("cookie missing SameSite=Lax: %s", raw)
		}
		if !hasPath {
			t.Errorf("cookie missing Path=%s: %s", wantPath, raw)
		}
	}
	if !sawSession || xsrfValue == "" {
		t.Fatalf("expected %s and XSRF-TOKEN cookies, got %v", sessionCookie, cookies)
	}
	return xsrfValue
}

func TestLoginCountersUseForwardedIPFromTrustedLocalProxy(t *testing.T) {
	c := tests.New(t, productionSubpathEnv())
	boss := admin(c)

	proxy := c.WithIP("127.0.0.1").
		WithHeader("Host", "tinoleaf.tino.page").
		WithHeader("X-Forwarded-Proto", "https")
	visitor := proxy.WithHeader("X-Forwarded-For", "203.0.113.7")

	// Five failed logins from visitor 203.0.113.7 through trusted local proxy 127.0.0.1 hit the
	// account-and-IP limit (5 / 15 min) for 203.0.113.7.
	for range 5 {
		visitor.PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
			"email": boss.Email, "password": "wrong password",
		}).AssertStatus(422)
	}
	visitor.PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
		"email": boss.Email, "password": "password",
	}).AssertTooManyRequests().AssertHeaderPresent("Retry-After")

	// Another visitor behind the same 127.0.0.1 proxy is NOT locked out.
	other := c.NewBrowser().WithIP("127.0.0.1").
		WithHeader("Host", "tinoleaf.tino.page").
		WithHeader("X-Forwarded-Proto", "https").
		WithHeader("X-Forwarded-For", "198.51.100.9")
	other.PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
		"email": boss.Email, "password": "password",
	}).AssertNoContent()

	// The per-IP limit (20 / 15 min) also tracks the forwarded visitor IP rather than 127.0.0.1.
	burst := proxy.WithHeader("X-Forwarded-For", "203.0.113.20")
	for i := range 20 {
		burst.PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
			"email": fmt.Sprintf("guest%d@example.com", i), "password": "wrong",
		}).AssertStatus(422)
	}
	burst.PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
		"email": "guest20@example.com", "password": "wrong",
	}).AssertTooManyRequests()

	proxy.WithHeader("X-Forwarded-For", "203.0.113.21").PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
		"email": "guest20@example.com", "password": "wrong",
	}).AssertStatus(422)
}

func TestSpoofedForwardedForFromUntrustedPeerIsIgnored(t *testing.T) {
	c := tests.New(t, productionSubpathEnv())
	boss := admin(c)

	// A direct client at 198.51.100.50 rotates spoofed X-Forwarded-For values; because it is not
	// 127.0.0.1, the proxy headers are stripped and all attempts count against 198.51.100.50.
	untrusted := c.WithIP("198.51.100.50").WithHeader("Host", "tinoleaf.tino.page")
	for i := 1; i <= 5; i++ {
		untrusted.WithHeader("X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i)).
			PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
				"email": boss.Email, "password": "wrong password",
			}).AssertStatus(422)
	}
	untrusted.WithHeader("X-Forwarded-For", "203.0.113.99").
		PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
			"email": boss.Email, "password": "password",
		}).AssertTooManyRequests()

	// The spoofed address 203.0.113.1 was never charged when arriving from the real proxy.
	c.NewBrowser().WithIP("127.0.0.1").
		WithHeader("Host", "tinoleaf.tino.page").
		WithHeader("X-Forwarded-Proto", "https").
		WithHeader("X-Forwarded-For", "203.0.113.1").
		PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
			"email": boss.Email, "password": "password",
		}).AssertNoContent()
}

func TestProductionSubpathProxyHandlesShellCookiesCSRFPaginationAndAssets(t *testing.T) {
	c := tests.New(t, productionSubpathEnv())
	boss := admin(c)

	// Local nginx sends plain HTTP to 127.0.0.1 with X-Forwarded-Proto: https and Host: tinoleaf.tino.page.
	proxied := c.WithIP("127.0.0.1").
		WithHeader("Host", "tinoleaf.tino.page").
		WithHeader("X-Forwarded-For", "203.0.113.7").
		WithHeader("X-Forwarded-Proto", "https")

	loginPage := proxied.Get("http://tinoleaf.tino.page/go/admin/login").AssertOK()
	if !loginPage.Request.IsSecure() {
		t.Fatalf("expected proxied request with X-Forwarded-Proto: https to be secure")
	}
	if got := loginPage.Request.IP(); got != "203.0.113.7" {
		t.Fatalf("Request.IP() = %q, want 203.0.113.7", got)
	}
	for _, want := range []string{
		`href="/go/vendor/tinoleaf/tinoleaf.css?id=`,
		`src="/go/vendor/tinoleaf/tinoleaf.js?id=`,
	} {
		if !strings.Contains(loginPage.Body, want) {
			t.Fatalf("login shell missing %q: %s", want, loginPage.Body)
		}
	}
	match := dataBootPattern.FindStringSubmatch(loginPage.Body)
	if match == nil {
		t.Fatalf("login shell missing data-boot: %s", loginPage.Body)
	}
	boot := html.UnescapeString(match[1])
	if !strings.Contains(boot, `"path":"/go/admin"`) {
		t.Fatalf("data-boot missing subpath panel path: %s", boot)
	}

	rawXSRF := assertSubpathCookies(t, loginPage.Header.Values("Set-Cookie"), "tinoleaf_go_session", "/go")
	xsrf, err := url.PathUnescape(rawXSRF)
	if err != nil {
		t.Fatalf("decode XSRF-TOKEN: %v", err)
	}

	// Cross-site request without CSRF token is rejected with 403 + X-CSRF-Error.
	proxied.WithHeader("Sec-Fetch-Site", "cross-site").
		PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
			"email": boss.Email, "password": "password",
		}).AssertForbidden().AssertHeader("X-Csrf-Error", "token-mismatch")

	// Signing in with the XSRF-TOKEN cookie echoed into X-XSRF-TOKEN succeeds and sets subpath cookies.
	signedIn := proxied.WithHeader("Sec-Fetch-Site", "cross-site").
		WithHeader("X-XSRF-TOKEN", xsrf).
		PostJSON("http://tinoleaf.tino.page/go/admin/_login", map[string]any{
			"email": boss.Email, "password": "password",
		}).AssertNoContent()
	assertSubpathCookies(t, signedIn.Header.Values("Set-Cookie"), "tinoleaf_go_session", "/go")

	// The authenticated session cookie works on /go/admin/_me and /go/admin/_rows/products.
	me := proxied.GetJSON("http://tinoleaf.tino.page/go/admin/_me").AssertOK()
	if !strings.Contains(me.Body, boss.Email) {
		t.Fatalf("_me body missing email %q: %s", boss.Email, me.Body)
	}

	// Pagination URLs generated behind the trusted proxy use https:// and the /go/admin subpath.
	rows := proxied.GetJSON("http://tinoleaf.tino.page/go/admin/_rows/products").AssertOK()
	var page struct {
		FirstPageURL string `json:"first_page_url"`
	}
	if err := json.Unmarshal([]byte(rows.Body), &page, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(page.FirstPageURL, "https://tinoleaf.tino.page/go/admin/_rows/products") {
		t.Fatalf("expected https subpath pagination URL, got %q", page.FirstPageURL)
	}

	// An untrusted peer's X-Forwarded-Proto: https is stripped, keeping http:// and IsSecure() == false.
	untrusted := c.NewBrowser().WithIP("198.51.100.50").
		WithHeader("Host", "tinoleaf.tino.page").
		WithHeader("X-Forwarded-Proto", "https")
	untrustedRows := untrusted.ActingAs(&boss).GetJSON("http://tinoleaf.tino.page/go/admin/_rows/products").AssertOK()
	if untrustedRows.Request.IsSecure() {
		t.Fatalf("expected untrusted X-Forwarded-Proto to be ignored")
	}
	var untrustedPage struct {
		FirstPageURL string `json:"first_page_url"`
	}
	if err := json.Unmarshal([]byte(untrustedRows.Body), &untrustedPage, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(untrustedPage.FirstPageURL, "http://tinoleaf.tino.page/go/admin/_rows/products") {
		t.Fatalf("expected http subpath pagination URL for untrusted peer, got %q", untrustedPage.FirstPageURL)
	}

	// TrustHosts in production rejects an untrusted Host header.
	c.NewBrowser().WithIP("127.0.0.1").
		WithHeader("Host", "evil.example").
		WithHeader("X-Forwarded-Proto", "https").
		Get("http://evil.example/go/admin/login").AssertStatus(400)

	// The app still serves the renderer bundle at its root /vendor/tinoleaf/ (nginx strips /go).
	proxied.Get("http://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js").AssertOK()

	// The welcome route stays at /.
	proxied.Get("http://tinoleaf.tino.page/").AssertOK()
}
