package tinoleaf_test

// "Forgot password?": _forgot-password answers the same for every email and sends a link built from APP_URL;
// _reset-password takes a token once, ends the user's sessions and signs nobody in
// (schema/v1/http-contract.md §4).

import (
	"strings"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/mail"
	"go.laravel.com/mailtest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

const (
	resetAppURL      = "https://shop.example.test"
	resetNewPassword = "mat khau moi rat dai"
	resetInvalid     = "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn."
)

func resetPanel() *tinoleaf.Panel[User] {
	return adminPanel().
		Profile(tinoleaf.NewProfile().TwoFactor("Tiệm bánh Lá")).
		PasswordReset(tinoleaf.NewPasswordReset[User]().TTLMinutes(30))
}

func newResetApp(t *testing.T) *laraveltest.Client {
	t.Helper()
	return newAppWithEnv(t, map[string]string{"APP_URL": resetAppURL}, resetPanel())
}

func forgotBody(email string) map[string]any { return map[string]any{"email": email} }

func resetBody(email, token string) map[string]any {
	return map[string]any{"email": email, "token": token, "password": resetNewPassword, "password_confirmation": resetNewPassword}
}

// resetLinks are the links in the emails the fake caught, oldest first.
func resetLinks(t *testing.T, sent *mailtest.Fake) []string {
	t.Helper()
	var links []string
	for _, email := range sent.Sent[mail.Message]() {
		start := strings.Index(email.Text, "https://")
		if start < 0 {
			t.Fatalf("no link in %q", email.Text)
		}
		links = append(links, strings.Fields(email.Text[start:])[0])
	}
	return links
}

func tokenOf(link string) string {
	_, rest, _ := strings.Cut(link, "token=")
	token, _, _ := strings.Cut(rest, "&")
	return token
}

func TestWithoutPasswordResetBothEndpointsAre404AndBootSaysNothing(t *testing.T) {
	c := newApp(t)
	makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_forgot-password", forgotBody("admin@example.vn")).AssertNotFound()
	c.PostJSON("/admin/_reset-password", resetBody("admin@example.vn", strings.Repeat("a", 43))).AssertNotFound()
	if body := c.Get("/admin/login").AssertOK().Body; strings.Contains(body, "password_reset") {
		t.Errorf("boot offers password reset: %s", body)
	}
}

func TestTheLoginPageOffersPasswordResetAndItsPagesAreServed(t *testing.T) {
	c := newResetApp(t)
	if body := c.Get("/admin/login").AssertOK().Body; !strings.Contains(body, "&#34;password_reset&#34;:true") && !strings.Contains(body, "&quot;password_reset&quot;:true") {
		t.Errorf("boot does not offer password reset: %s", body)
	}
	c.Get("/admin/forgot-password").AssertOK()
	c.Get("/admin/reset-password?token=x&email=y").AssertOK()
}

func TestTheResetLinkStartsWithAppURLWhateverHostTheRequestNames(t *testing.T) {
	c := newResetApp(t)
	sent := mailtest.New(c)
	makeUser(t, c, "admin@example.vn", true, false)
	c.WithHeader("X-Forwarded-Host", "evil.example.com").WithHeader("Forwarded", "host=evil.example.com").
		PostJSON("http://evil.example.com/admin/_forgot-password", forgotBody("admin@example.vn")).AssertOK()
	emails := sent.Sent[mail.Message]()
	if len(emails) != 1 || !emails[0].HasTo("admin@example.vn") || emails[0].Subject != "Đặt lại mật khẩu Tiệm bánh <Lá>" {
		t.Fatalf("emails %+v", emails)
	}
	link := resetLinks(t, sent)[0]
	if !strings.HasPrefix(link, resetAppURL+"/admin/reset-password?token=") || !strings.HasSuffix(link, "&email=admin%40example.vn") {
		t.Errorf("link %s", link)
	}
	if len(tokenOf(link)) != 43 || strings.Contains(emails[0].Text, "evil") || !strings.Contains(emails[0].Text, "30 phút") {
		t.Errorf("email %q", emails[0].Text)
	}
}

func TestEveryEmailGetsTheSameAnswerAndOnlyARealAllowedOneIsMailed(t *testing.T) {
	c := newResetApp(t)
	sent := mailtest.New(c)
	makeUser(t, c, "admin@example.vn", true, false)
	makeUser(t, c, "locked@example.vn", true, true)
	makeUser(t, c, "customer@example.vn", false, false)

	first := c.PostJSON("/admin/_forgot-password", forgotBody("admin@example.vn")).AssertOK()
	assertSchema(t, "ActionResult", first.Body)
	sameJSON(t, []byte(first.Body), []byte(`{"notification":{"status":"success","title":"Nếu email có tài khoản, liên kết đặt lại mật khẩu đã được gửi."}}`))
	for _, email := range []string{"nobody@example.vn", "locked@example.vn", "customer@example.vn", "admin@example.vn"} {
		if body := c.PostJSON("/admin/_forgot-password", forgotBody(email)).AssertOK().Body; body != first.Body {
			t.Errorf("%s: %s", email, body)
		}
	}
	emails := sent.Sent[mail.Message]()
	if len(emails) != 1 || !emails[0].HasTo("admin@example.vn") {
		t.Fatalf("one email, to the admin only: %+v", emails)
	}
}

func TestAResetLinkWorksOnceEndsTheSessionsAndTwoStepSignInStillApplies(t *testing.T) {
	c := newResetApp(t)
	sent := mailtest.New(c)
	admin := makeUser(t, c, "admin@example.vn", true, false)
	signed := c.NewBrowser()
	signed.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	remembered := c.NewBrowser()
	remembered.PostJSON("/admin/_login", loginBody("admin@example.vn", password, true)).AssertNoContent()
	before := rememberTokenOf(t, c, admin.ID)

	c.PostJSON("/admin/_forgot-password", forgotBody("admin@example.vn")).AssertOK()
	token := tokenOf(resetLinks(t, sent)[0])
	done := c.PostJSON("/admin/_reset-password", resetBody("admin@example.vn", token)).AssertOK()
	assertSchema(t, "ActionResult", done.Body)
	if !strings.Contains(done.Body, "Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới.") {
		t.Errorf("done %s", done.Body)
	}
	c.Get("/signed-in").AssertOK().AssertSee("false")

	// The old sessions and the remember cookie no longer open the panel.
	signed.Get("/admin/_me").AssertUnauthorized()
	remembered.Get("/admin/_me").AssertUnauthorized()
	c.NewBrowser().PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertUnprocessable()
	// Used once: the same token fails with the one message on token.
	c.PostJSON("/admin/_reset-password", resetBody("admin@example.vn", token)).
		AssertUnprocessable().AssertInvalidMessage("token", resetInvalid)
	if after := rememberTokenOf(t, c, admin.ID); after == "" || after == before {
		t.Errorf("remember token %q, was %q", after, before)
	}

	// Two-step sign-in is not skipped by a reset.
	turnOn(t, c, admin)
	challenge := c.NewBrowser().PostJSON("/admin/_login", loginBody("admin@example.vn", resetNewPassword, false)).AssertOK()
	sameJSON(t, []byte(challenge.Body), []byte(`{"two_factor_required":true}`))
}

func rememberTokenOf(t *testing.T, c *laraveltest.Client, id int64) string {
	t.Helper()
	user, err := model.Find[User](c.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	return user.AuthRememberToken()
}

func TestAResetDeletesTheStoredSessions(t *testing.T) {
	t.Setenv("SESSION_DRIVER", "database")
	c := newResetApp(t)
	sent := mailtest.New(c)
	admin := makeUser(t, c, "admin@example.vn", true, false)
	c.NewBrowser().PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	count := func() int {
		n, err := db.Table("sessions").Where("user_id", "=", admin.AuthIdentifier()).Count(c.Context())
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	if count() != 1 {
		t.Fatalf("sessions before: %d", count())
	}
	c.PostJSON("/admin/_forgot-password", forgotBody("admin@example.vn")).AssertOK()
	c.PostJSON("/admin/_reset-password", resetBody("admin@example.vn", tokenOf(resetLinks(t, sent)[0]))).AssertOK()
	if count() != 0 {
		t.Errorf("sessions after: %d", count())
	}
}

func TestAUserLockedAfterTheLinkCannotUseIt(t *testing.T) {
	c := newResetApp(t)
	sent := mailtest.New(c)
	admin := makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_forgot-password", forgotBody("admin@example.vn")).AssertOK()
	token := tokenOf(resetLinks(t, sent)[0])
	if err := model.Update(c.Context(), admin, db.Values{"is_locked": true}); err != nil {
		t.Fatal(err)
	}
	c.PostJSON("/admin/_reset-password", resetBody("admin@example.vn", token)).
		AssertUnprocessable().AssertInvalidMessage("token", resetInvalid)
}

func TestAResetTokenWorksOnlyForItsOwnEmail(t *testing.T) {
	c := newResetApp(t)
	sent := mailtest.New(c)
	makeUser(t, c, "admin@example.vn", true, false)
	makeUser(t, c, "other@example.vn", true, false)
	c.PostJSON("/admin/_forgot-password", forgotBody("admin@example.vn")).AssertOK()
	token := tokenOf(resetLinks(t, sent)[0])
	for _, tc := range []struct{ email, token string }{
		{"other@example.vn", token},
		{"nobody@example.vn", token},
		{"admin@example.vn", strings.Repeat("x", 43)},
		{"admin@example.vn", "short"},
		{"", token},
	} {
		c.PostJSON("/admin/_reset-password", resetBody(tc.email, tc.token)).
			AssertUnprocessable().AssertInvalidMessage("token", resetInvalid)
	}
	// From another address: the five refusals above used up this one's tries.
	c.WithIP("203.0.113.50").PostJSON("/admin/_reset-password", resetBody("admin@example.vn", token)).AssertOK()
}

func TestTheNewPasswordFollowsTheProfilePolicy(t *testing.T) {
	c := newResetApp(t)
	token := strings.Repeat("t", 43)
	for _, tc := range []struct{ password, confirmation, field, message string }{
		{"", "", "password", "Nhập mật khẩu mới."},
		{"ngan", "ngan", "password", "Mật khẩu mới cần ít nhất 12 ký tự."},
		{resetNewPassword, "khac", "password_confirmation", "Mật khẩu nhập lại không khớp."},
	} {
		c.PostJSON("/admin/_reset-password", map[string]any{
			"email": "a@example.vn", "token": token, "password": tc.password, "password_confirmation": tc.confirmation,
		}).AssertUnprocessable().AssertInvalidMessage(tc.field, tc.message)
	}
	c.PostJSON("/admin/_forgot-password", forgotBody("")).AssertUnprocessable().AssertInvalidMessage("email", "Nhập email.")
	c.PostJSON("/admin/_forgot-password", forgotBody("khong-phai-email")).
		AssertUnprocessable().AssertInvalidMessage("email", "Email không đúng định dạng.")
}

func TestThreeLinksPerEmailAndTenPerAddressThen429(t *testing.T) {
	c := newResetApp(t)
	for range 3 {
		c.PostJSON("/admin/_forgot-password", forgotBody("Nobody@Example.vn")).AssertOK()
	}
	refused := c.PostJSON("/admin/_forgot-password", forgotBody("nobody@example.vn")).AssertStatus(429).AssertHeaderPresent("Retry-After")
	assertSchema(t, "Error", refused.Body)

	from := c.WithIP("203.0.113.9")
	for i := range 10 {
		from.PostJSON("/admin/_forgot-password", forgotBody("someone"+string(rune('a'+i))+"@example.vn")).AssertOK()
	}
	from.PostJSON("/admin/_forgot-password", forgotBody("another@example.vn")).AssertStatus(429).AssertHeaderPresent("Retry-After")
}

func TestFiveWrongTokensThen429EvenWithTheRightOne(t *testing.T) {
	c := newResetApp(t)
	sent := mailtest.New(c)
	makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_forgot-password", forgotBody("admin@example.vn")).AssertOK()
	token := tokenOf(resetLinks(t, sent)[0])
	for range 5 {
		c.PostJSON("/admin/_reset-password", resetBody("admin@example.vn", strings.Repeat("w", 43))).AssertUnprocessable()
	}
	c.PostJSON("/admin/_reset-password", resetBody("admin@example.vn", token)).AssertStatus(429).AssertHeaderPresent("Retry-After")
	c.NewBrowser().PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
}

func TestTheResetEndpointsNeedCSRFLikeEveryOtherWrite(t *testing.T) {
	c := newResetApp(t)
	c.WithHeader("Sec-Fetch-Site", "cross-site").PostJSON("/admin/_forgot-password", forgotBody("a@example.vn")).
		AssertForbidden().AssertHeader("X-CSRF-Error", "token-mismatch")
}

func TestWithoutAppKeyBothEndpointsFailTheSameForEveryEmail(t *testing.T) {
	c := newAppWithEnv(t, map[string]string{"APP_URL": resetAppURL, "APP_KEY": ""}, resetPanel())
	sent := mailtest.New(c)
	makeUser(t, c, "admin@example.vn", true, false)
	for _, email := range []string{"admin@example.vn", "nobody@example.vn"} {
		c.PostJSON("/admin/_forgot-password", forgotBody(email)).AssertServerError()
		c.PostJSON("/admin/_reset-password", resetBody(email, strings.Repeat("t", 43))).AssertServerError()
	}
	if emails := sent.Sent[mail.Message](); len(emails) != 0 {
		t.Errorf("emails %+v", emails)
	}
}
