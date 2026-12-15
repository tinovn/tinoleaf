package tinoleaf_test

import (
	json "encoding/json/v2"
	"html"
	"os"
	"regexp"
	"strings"
	"testing"

	"go.laravel.com/webtest"
)

var panelHeaders = map[string]string{
	"Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
	"X-Frame-Options":         "DENY",
	"X-Content-Type-Options":  "nosniff",
	"Referrer-Policy":         "same-origin",
	"Cache-Control":           "no-store",
}

func assertPanelHeaders(t *testing.T, res *webtest.Response) {
	t.Helper()
	for k, v := range panelHeaders {
		if got := res.Header.Get(k); got != v {
			t.Errorf("%s %s: %s = %q, want %q", res.Request.Method, res.Request.URL.Path, k, got, v)
		}
	}
}

func TestSecurityHeadersOnEveryPanelResponse(t *testing.T) {
	c := newApp(t)
	makeUser(t, c, "admin@example.vn", true, false)
	assertPanelHeaders(t, c.Get("/admin").AssertOK())
	assertPanelHeaders(t, c.Get("/admin/products/12/edit").AssertOK())
	assertPanelHeaders(t, c.Get("/admin/_me").AssertUnauthorized())
	assertPanelHeaders(t, c.Get("/admin/_nothing").AssertNotFound())
	assertPanelHeaders(t, c.PutJSON("/admin/_me", nil).AssertMethodNotAllowed())
	assertPanelHeaders(t, c.DeleteJSON("/admin/_login").AssertMethodNotAllowed())
	assertPanelHeaders(t, c.PostJSON("/admin/_login", map[string]any{}).AssertStatus(422))
	csrf := c.WithHeader("Sec-Fetch-Site", "cross-site").PostJSON("/admin/_login", loginBody("admin@example.vn", password, false))
	csrf.AssertForbidden().AssertHeader("X-CSRF-Error", "token-mismatch")
	assertPanelHeaders(t, csrf)
	for range 5 {
		c.PostJSON("/admin/_login", loginBody("admin@example.vn", "wrong password!", false))
	}
	assertPanelHeaders(t, c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertTooManyRequests())
	c.PostJSON("/admin/_logout", nil).AssertNoContent()

	// The app's own pages keep the app's headers.
	for _, path := range []string{"/session-id", "/administrator"} {
		if got := c.Get(path).Header.Get("Content-Security-Policy"); got != "" {
			t.Errorf("%s has the panel's policy", path)
		}
	}
}

var bootAttr = regexp.MustCompile(`<div id="tinoleaf" data-boot="([^"]*)"></div>`)

func TestTheShellPage(t *testing.T) {
	c := newApp(t)
	res := c.Get("/admin/orders").AssertOK()
	body := res.Body
	if strings.Contains(body, "<script>") || strings.Contains(body, "<style") || strings.Contains(body, " style=") {
		t.Errorf("inline script or style: %s", body)
	}
	for _, want := range []string{`<html lang="vi">`, `<title>Tiệm bánh &lt;Lá&gt;</title>`, `/vendor/tinoleaf/tinoleaf.css?id=`, `<script type="module" src="`, `/vendor/tinoleaf/tinoleaf.js?id=`} {
		if !strings.Contains(body, want) {
			t.Errorf("no %q in %s", want, body)
		}
	}
	m := bootAttr.FindStringSubmatch(body)
	if m == nil {
		t.Fatalf("no boot attribute: %s", body)
	}
	boot := html.UnescapeString(m[1])
	assertSchema(t, "Boot", boot)
	var parsed struct {
		Panel struct {
			Brand struct {
				Name string `json:"name"`
			} `json:"brand"`
		} `json:"panel"`
	}
	if err := json.Unmarshal([]byte(boot), &parsed); err != nil || parsed.Panel.Brand.Name != "Tiệm bánh <Lá>" {
		t.Errorf("boot %s: %v", boot, err)
	}
}

func TestTheShellPageWithAssetPrefix(t *testing.T) {
	c := newApp(t, adminPanel().Path("/go/admin").AssetPrefix("/go"))
	res := c.Get("/go/admin/login").AssertOK()
	assertPanelHeaders(t, res)
	body := res.Body
	for _, want := range []string{
		`<link rel="stylesheet" href="/go/vendor/tinoleaf/tinoleaf.css?id=`,
		`<script type="module" src="/go/vendor/tinoleaf/tinoleaf.js?id=`,
	} {
		if !strings.Contains(body, want) {
			t.Errorf("missing %q in %s", want, body)
		}
	}
	if strings.Contains(body, `href="http`) || strings.Contains(body, `src="http`) {
		t.Errorf("prefixed assets should be root-relative: %s", body)
	}
	m := bootAttr.FindStringSubmatch(body)
	if m == nil {
		t.Fatalf("no boot attribute: %s", body)
	}
	boot := html.UnescapeString(m[1])
	assertSchema(t, "Boot", boot)
	var parsed struct {
		Panel struct {
			Path string `json:"path"`
		} `json:"panel"`
	}
	if err := json.Unmarshal([]byte(boot), &parsed); err != nil || parsed.Panel.Path != "/go/admin" {
		t.Errorf("boot %s: %v", boot, err)
	}

	c.Get("/vendor/tinoleaf/tinoleaf.js").AssertOK()
	c.Get("/vendor/tinoleaf/tinoleaf.css").AssertOK()
	c.Get("/go/vendor/tinoleaf/tinoleaf.js").AssertNotFound()
}

func TestTheShellListsDemoLoginsOnlyWhenSet(t *testing.T) {
	t.Run("without demo logins", func(t *testing.T) {
		plain := newApp(t).Get("/admin/login").AssertOK()
		if m := bootAttr.FindStringSubmatch(plain.Body); m == nil || strings.Contains(html.UnescapeString(m[1]), "demo_logins") {
			t.Fatalf("a panel without demo logins must not send any: %s", plain.Body)
		}
	})

	t.Run("with demo logins", func(t *testing.T) {
		c := newApp(t, adminPanel().
			DemoLogin("Quản trị Shop", "admin@example.com", "tinoleaf-demo-2026").
			DemoLogin("Người dùng không có quyền", "user@example.com", "tinoleaf-demo-2026"))
		res := c.Get("/admin/login").AssertOK()
		m := bootAttr.FindStringSubmatch(res.Body)
		if m == nil {
			t.Fatalf("no boot attribute: %s", res.Body)
		}
		boot := html.UnescapeString(m[1])
		assertSchema(t, "Boot", boot)
		var parsed struct {
			DemoLogins []struct {
				Label    string `json:"label"`
				Email    string `json:"email"`
				Password string `json:"password"`
			} `json:"demo_logins"`
		}
		if err := json.Unmarshal([]byte(boot), &parsed); err != nil {
			t.Fatal(err)
		}
		if len(parsed.DemoLogins) != 2 || parsed.DemoLogins[0].Email != "admin@example.com" ||
			parsed.DemoLogins[1].Label != "Người dùng không có quyền" || parsed.DemoLogins[1].Password != "tinoleaf-demo-2026" {
			t.Errorf("demo logins %+v", parsed.DemoLogins)
		}
	})
}

// The renderer loads parts of itself on demand (the login page's 3D scene): every file under dist/chunks is
// served beside tinoleaf.js.
func TestLazyChunksOfTheBundleAreServed(t *testing.T) {
	entries, err := os.ReadDir("dist/chunks")
	if err != nil || len(entries) == 0 {
		t.Fatalf("dist/chunks: %v (%d files)", err, len(entries))
	}
	c := newApp(t)
	for _, e := range entries {
		res := c.Get("/vendor/tinoleaf/chunks/" + e.Name()).AssertOK()
		if ct := res.Header.Get("Content-Type"); !strings.Contains(ct, "javascript") {
			t.Errorf("%s: content-type %q", e.Name(), ct)
		}
	}
}
