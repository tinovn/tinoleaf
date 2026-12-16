package tinoleaf_test

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/internal/schematest"
)

func loginBody(email, pw string, remember bool) map[string]any {
	return map[string]any{"email": email, "password": pw, "remember": remember}
}

func loginFixture(t *testing.T) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", "validation-error.login.json"))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestSignInKeepsTheSessionOnlyForAPanelUser(t *testing.T) {
	c := newApp(t)
	admin := makeUser(t, c, "admin@example.vn", true, false)
	before := c.Get("/session-id").AssertOK().Body

	res := c.PostJSON("/admin/_login", loginBody("  admin@example.vn ", password, false))
	res.AssertNoContent().AssertCookieMissing("remember_web")
	if after := c.Get("/session-id").Body; after == before || after == "" {
		t.Errorf("the session id did not change on sign-in")
	}
	me := c.Get("/admin/_me").AssertOK()
	assertSchema(t, "Me", me.Body)
	sameJSON(t, []byte(me.Body), []byte(fmt.Sprintf(`{"id":%q,"name":"Minh Anh","email":"admin@example.vn"}`, strconv.FormatInt(admin.ID, 10))))

	c.PostJSON("/admin/_logout", nil).AssertNoContent()
	c.Get("/admin/_me").AssertUnauthorized()
	c.PostJSON("/admin/_logout", nil).AssertNoContent() // open to guests
}

func TestTheRememberCookieOnlyWhenAsked(t *testing.T) {
	c := newApp(t)
	makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, true)).AssertNoContent().AssertCookiePresent("remember_web")
}

func TestEveryRefusalIsTheSame422(t *testing.T) {
	cases := map[string]struct {
		email, pw     string
		admin, locked bool
	}{
		"wrong password":  {"admin@example.vn", "wrong password!", true, false},
		"unknown email":   {"nobody@example.vn", password, true, false},
		"no panel access": {"admin@example.vn", password, false, false},
		"locked account":  {"admin@example.vn", password, true, true},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			c := newApp(t)
			makeUser(t, c, "admin@example.vn", tc.admin, tc.locked)
			res := c.PostJSON("/admin/_login", loginBody(tc.email, tc.pw, true))
			res.AssertStatus(422).AssertCookieMissing("remember_web")
			assertSchema(t, "ValidationError", res.Body)
			sameJSON(t, []byte(res.Body), loginFixture(t))
			c.Get("/admin/_me").AssertUnauthorized()
			if c.Get("/signed-in").Body != "false" {
				t.Errorf("a refused sign-in left the user signed in")
			}
		})
	}
}

func TestARefusedSignInKeepsTheAppsOwnSession(t *testing.T) {
	c := newApp(t)
	makeUser(t, c, "user@example.vn", false, false)
	c.PostJSON("/app-login", map[string]any{"email": "user@example.vn"}).AssertNoContent()
	c.PostJSON("/admin/_login", loginBody("user@example.vn", password, false)).AssertStatus(422)
	if c.Get("/signed-in").Body != "true" {
		t.Errorf("the app's session was signed out")
	}
	res := c.Get("/admin/_me").AssertForbidden()
	assertSchema(t, "Error", res.Body)
	if !strings.Contains(res.Body, "không được vào khu quản trị") {
		t.Errorf("403 body %s", res.Body)
	}
}

func TestMissingFieldsAreNamedAndNotCounted(t *testing.T) {
	c := newApp(t)
	makeUser(t, c, "admin@example.vn", true, false)
	for range 25 {
		res := c.PostJSON("/admin/_login", map[string]any{"email": " "})
		res.AssertStatus(422)
		assertSchema(t, "ValidationError", res.Body)
		if !strings.Contains(res.Body, "Nhập email.") || !strings.Contains(res.Body, "Nhập mật khẩu.") {
			t.Fatalf("body %s", res.Body)
		}
	}
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
}

func TestSignInCounters(t *testing.T) {
	t.Run("account and IP: 5 in 15 minutes, any case of the email", func(t *testing.T) {
		c := newApp(t)
		makeUser(t, c, "admin@example.vn", true, false)
		a := c.WithIP("203.0.113.7")
		for range 5 {
			a.PostJSON("/admin/_login", loginBody("Admin@Example.vn", "wrong password!", false)).AssertStatus(422)
		}
		res := a.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false))
		res.AssertTooManyRequests().AssertHeaderPresent("Retry-After")
		assertSchema(t, "Error", res.Body)
		c.Get("/admin/_me").AssertUnauthorized()
		// Someone at another address who only knows the email cannot lock its owner out.
		c.WithIP("198.51.100.9").PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	})
	t.Run("account and IP: marks, decomposed marks and full-width letters are one account", func(t *testing.T) {
		c := newApp(t)
		makeUser(t, c, "admin@example.vn", true, false)
		for _, email := range []string{"ADMIN@EXAMPLE.VN", "\u00e1dmin@example.vn", "a\u0301dmin@example.vn", "\uff41\uff44\uff4d\uff49\uff4e@example.vn", "\u1ea0dmin@example.vn"} {
			c.PostJSON("/admin/_login", loginBody(email, "wrong password!", false)).AssertStatus(422)
		}
		c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertTooManyRequests()
	})
	t.Run("IP: 20 in 15 minutes over every account, an IPv6 /64 counts as one", func(t *testing.T) {
		c := newApp(t)
		for i := range 20 {
			ip := fmt.Sprintf("2001:db8:1:2::%x", i+1)
			c.WithIP(ip).PostJSON("/admin/_login", loginBody(fmt.Sprintf("u%d@example.vn", i), "wrong password!", false)).AssertStatus(422)
		}
		c.WithIP("2001:db8:1:2:ffff::1").PostJSON("/admin/_login", loginBody("other@example.vn", "wrong password!", false)).AssertTooManyRequests()
		c.WithIP("2001:db8:1:3::1").PostJSON("/admin/_login", loginBody("other@example.vn", "wrong password!", false)).AssertStatus(422)
	})
	t.Run("account: 50 in an hour from every IP", func(t *testing.T) {
		c := newApp(t)
		makeUser(t, c, "admin@example.vn", true, false)
		for i := range 50 {
			c.WithIP(fmt.Sprintf("198.51.100.%d", i+1)).PostJSON("/admin/_login", loginBody("admin@example.vn", "wrong password!", false)).AssertStatus(422)
		}
		c.WithIP("192.0.2.1").PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertTooManyRequests()
	})
	t.Run("a success clears the account's counters", func(t *testing.T) {
		c := newApp(t)
		makeUser(t, c, "admin@example.vn", true, false)
		for range 4 {
			c.PostJSON("/admin/_login", loginBody("admin@example.vn", "wrong password!", false)).AssertStatus(422)
		}
		c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
		c.PostJSON("/admin/_logout", nil).AssertNoContent()
		for range 4 {
			c.PostJSON("/admin/_login", loginBody("admin@example.vn", "wrong password!", false)).AssertStatus(422)
		}
		c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	})
}

func TestThePanelGateOnEveryEndpoint(t *testing.T) {
	c := newApp(t)
	res := c.Get("/admin/_me").AssertUnauthorized()
	assertSchema(t, "Error", res.Body)

	locked := makeUser(t, c, "locked@example.vn", true, true)
	c.ActingAs(locked).Get("/admin/_me").AssertForbidden()

	admin := makeUser(t, c, "admin@example.vn", true, false)
	c.ActingAs(admin).Get("/admin/_me").AssertOK()
}

// An Access policy that fails (a database error, not a refusal) answers like a refusal at sign-in: a 404
// or 500 would tell that the password was right. The error is reported.
func TestAFailingAccessPolicyAnswersLikeARefusal(t *testing.T) {
	broken := errors.New("roles table is down")
	panel := tinoleaf.NewPanel[User]("admin").
		Access(func(ctx context.Context, u *User) error {
			if u.Email == "broken@example.vn" {
				return broken
			}
			return viewPanel(ctx, u)
		}).
		LoginGuard(func(u *User) bool { return !u.IsLocked })
	c := newApp(t, panel)
	makeUser(t, c, "broken@example.vn", true, false)
	makeUser(t, c, "admin@example.vn", true, false)
	failed := c.PostJSON("/admin/_login", loginBody("broken@example.vn", password, false)).AssertStatus(422)
	wrong := c.PostJSON("/admin/_login", loginBody("admin@example.vn", "wrong password!", false)).AssertStatus(422)
	sameJSON(t, []byte(failed.Body), []byte(wrong.Body))
	c.AssertReported(broken)
	c.GetJSON("/admin/_me").AssertUnauthorized()
}
