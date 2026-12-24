package tinoleaf_test

import (
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	json "encoding/json/v2"
	"fmt"
	"slices"
	"strings"
	"testing"

	"go.laravel.com/laraveltest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

const (
	macChrome    = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
	iPhoneSafari = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
)

func profilePanel() *tinoleaf.Panel[User] {
	return adminPanel().StaffArea().EnvironmentLabel("Thử nghiệm").EmptyEntryText("Chưa có").FlushTabs().
		Profile(tinoleaf.NewProfile().TwoFactor("Tiệm bánh Lá").Sessions())
}

// codeOf is the code of a secret as the setup shows it (in groups of four) at step.
func codeOf(t *testing.T, secret string, step int64) string {
	t.Helper()
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(strings.ReplaceAll(secret, " ", ""))
	if err != nil {
		t.Fatal(err)
	}
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, uint64(step))
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	return fmt.Sprintf("%06d", binary.BigEndian.Uint32(sum[offset:offset+4])&0x7fffffff%1_000_000)
}

func decode[T any](t *testing.T, body string) T {
	t.Helper()
	var v T
	if err := json.Unmarshal([]byte(body), &v); err != nil {
		t.Fatalf("%v in %s", err, body)
	}
	return v
}

// signedIn is a browser with its own user agent, signed in to the admin panel.
func signedIn(t *testing.T, c *laraveltest.Client, agent, pw string) *laraveltest.Client {
	t.Helper()
	browser := c.NewBrowser().WithHeader("User-Agent", agent)
	browser.PostJSON("/admin/_login", loginBody("admin@example.vn", pw, false)).AssertNoContent()
	return browser
}

func currentPassword(pw string) map[string]any { return map[string]any{"current_password": pw} }

func TestTheProfilePageSaysWhatItOffers(t *testing.T) {
	c := newApp(t, profilePanel())
	makeUser(t, c, "admin@example.vn", true, false)
	browser := signedIn(t, c, macChrome, password)
	res := browser.Get("/admin/_schema?page=profile").AssertOK()
	assertSchema(t, "Page", res.Body)
	page := decode[tinoschema.Page](t, res.Body)
	if page.Page.Kind != tinoschema.PageKindProfile || page.Page.Title != "Hồ sơ và bảo mật" {
		t.Errorf("page %+v", page.Page)
	}
	if page.Panel.Area != tinoschema.PanelAreaStaff || page.Panel.EnvironmentLabel != "Thử nghiệm" || page.Panel.EmptyEntryText != "Chưa có" || !page.Panel.HasProfile || !page.Panel.FlushTabs {
		t.Errorf("panel %+v", page.Panel)
	}
	want := tinoschema.ProfileCapabilities{ChangePassword: true, PasswordMinLength: 12, TwoFactor: true}
	if page.Profile == nil || *page.Profile != want {
		t.Errorf("profile %+v", page.Profile)
	}
	// A resource page has no profile.
	if strings.Contains(browser.Get("/admin/_schema?page=").AssertOK().Body, `"profile"`) {
		t.Errorf("the dashboard carries the profile")
	}
}

func TestThePasswordChangesAfterTheCurrentOne(t *testing.T) {
	c := newApp(t, profilePanel())
	makeUser(t, c, "admin@example.vn", true, false)
	browser := signedIn(t, c, macChrome, password)
	const path = "/admin/_profile/password"
	const fresh = "mat khau moi rat dai"
	for _, tc := range []struct {
		body           map[string]any
		field, message string
	}{
		{map[string]any{"current_password": password, "password": "ngan", "password_confirmation": "ngan"}, "password", "Mật khẩu mới cần ít nhất 12 ký tự."},
		{map[string]any{"current_password": password, "password": strings.Repeat("ắ", 25), "password_confirmation": strings.Repeat("ắ", 25)}, "password", "Mật khẩu mới quá dài: tối đa 72 byte (chữ có dấu tính 2 đến 3 byte)."},
		{map[string]any{"current_password": password, "password": fresh, "password_confirmation": "khac"}, "password_confirmation", "Mật khẩu nhập lại không khớp."},
		{map[string]any{"current_password": "sai", "password": fresh, "password_confirmation": fresh}, "current_password", "Mật khẩu hiện tại không đúng."},
		{map[string]any{"password": fresh, "password_confirmation": fresh}, "current_password", "Nhập mật khẩu hiện tại."},
	} {
		res := browser.PostJSON(path, tc.body).AssertUnprocessable().AssertInvalidMessage(tc.field, tc.message)
		assertSchema(t, "ValidationError", res.Body)
	}
	before := browser.Get("/session-id").Body
	browser.PostJSON(path, map[string]any{"current_password": password, "password": fresh, "password_confirmation": fresh}).AssertNoContent()
	if browser.Get("/session-id").Body == before {
		t.Errorf("the session kept its id")
	}
	browser.Get("/admin/_me").AssertOK()
	c.NewBrowser().PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertUnprocessable()
	signedIn(t, c, macChrome, fresh)
}

func TestFiveWrongCurrentPasswordsAreRefused(t *testing.T) {
	c := newApp(t, profilePanel())
	makeUser(t, c, "admin@example.vn", true, false)
	browser := signedIn(t, c, macChrome, password)
	for range 5 {
		browser.PostJSON("/admin/_profile/2fa/setup", currentPassword("sai")).AssertUnprocessable()
	}
	browser.PostJSON("/admin/_profile/2fa/setup", currentPassword(password)).AssertTooManyRequests()
}

func TestTwoStepSignInTurnsOnWithAFirstCodeAndOffWithThePassword(t *testing.T) {
	c := newApp(t, profilePanel())
	makeUser(t, c, "admin@example.vn", true, false)
	browser := signedIn(t, c, macChrome, password)

	res := browser.PostJSON("/admin/_profile/2fa/setup", currentPassword(password)).AssertOK()
	assertSchema(t, "TwoFactorSetupResponse", res.Body)
	setup := decode[tinoschema.TwoFactorSetupResponse](t, res.Body)
	if !strings.HasPrefix(setup.QRSVGDataURL, "data:image/svg+xml;base64,") {
		t.Errorf("qr %.40s", setup.QRSVGDataURL)
	}
	browser.PostJSON("/admin/_profile/2fa/confirm", codeBody("000000")).AssertUnprocessable()
	res = browser.PostJSON("/admin/_profile/2fa/confirm", codeBody(codeOf(t, setup.Secret, totpStep()))).AssertOK()
	assertSchema(t, "RecoveryCodesResponse", res.Body)
	codes := decode[tinoschema.RecoveryCodesResponse](t, res.Body).RecoveryCodes
	if len(codes) != 8 {
		t.Fatalf("%d recovery codes", len(codes))
	}

	page := decode[tinoschema.Page](t, browser.Get("/admin/_schema?page=profile").AssertOK().Body)
	if page.Profile == nil || !page.Profile.TwoFactorEnabled || page.Profile.RecoveryCodesLeft == nil || *page.Profile.RecoveryCodesLeft != 8 {
		t.Errorf("profile %+v", page.Profile)
	}
	browser.PostJSON("/admin/_profile/2fa/setup", currentPassword(password)).AssertUnprocessable().
		AssertInvalidMessage("code", "Xác thực hai bước đang bật. Tắt đi trước khi cài lại.")

	res = browser.PostJSON("/admin/_profile/2fa/recovery-codes", currentPassword(password)).AssertOK()
	fresh := decode[tinoschema.RecoveryCodesResponse](t, res.Body).RecoveryCodes
	if slices.Equal(fresh, codes) {
		t.Errorf("the recovery codes did not change")
	}

	other := c.NewBrowser()
	other.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	other.PostJSON("/admin/_login/2fa", codeBody(codes[0])).AssertUnprocessable()
	other.PostJSON("/admin/_login/2fa", codeBody(fresh[0])).AssertNoContent()

	browser.DeleteJSON("/admin/_profile/2fa", currentPassword(password)).AssertNoContent()
	signedIn(t, c, macChrome, password)
	browser.PostJSON("/admin/_profile/2fa/recovery-codes", currentPassword(password)).AssertUnprocessable().
		AssertInvalidMessage("code", "Xác thực hai bước đang tắt.")
}

func TestReset2FATurnsItOffFromTheShell(t *testing.T) {
	c := newApp(t, profilePanel())
	makeUser(t, c, "admin@example.vn", true, false)
	browser := signedIn(t, c, macChrome, password)
	setup := decode[tinoschema.TwoFactorSetupResponse](t, browser.PostJSON("/admin/_profile/2fa/setup", currentPassword(password)).AssertOK().Body)
	browser.PostJSON("/admin/_profile/2fa/confirm", codeBody(codeOf(t, setup.Secret, totpStep()))).AssertOK()
	c.NewBrowser().PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()

	c.Command("tinoleaf:reset-2fa admin@example.vn").AssertSuccessful().AssertErrorOutputContains("Đã tắt xác thực hai bước")
	signedIn(t, c, macChrome, password)
	c.Command("tinoleaf:reset-2fa khong-co@example.vn").AssertFailed()
}

func TestTheSessionListShowsDevicesAndEndsTheOthers(t *testing.T) {
	t.Setenv("SESSION_DRIVER", "database")
	c := newApp(t, profilePanel())
	makeUser(t, c, "admin@example.vn", true, false)
	phone := signedIn(t, c, iPhoneSafari, password)
	laptop := signedIn(t, c, macChrome, password)

	res := laptop.Get("/admin/_profile/sessions").AssertOK()
	assertSchema(t, "SessionsResponse", res.Body)
	sessions := decode[tinoschema.SessionsResponse](t, res.Body).Sessions
	if len(sessions) != 2 {
		t.Fatalf("sessions %s", res.Body)
	}
	current := slices.IndexFunc(sessions, func(s tinoschema.SessionItem) bool { return s.Current })
	if current < 0 || sessions[current].Device != "Chrome trên macOS" || len(sessions[current].ID) != 32 {
		t.Errorf("sessions %s", res.Body)
	}
	if !slices.ContainsFunc(sessions, func(s tinoschema.SessionItem) bool { return s.Device == "Safari trên iOS" && !s.Current }) {
		t.Errorf("no phone in %s", res.Body)
	}
	if strings.Contains(res.Body, laptop.Get("/session-id").Body) {
		t.Errorf("the list shows a session id")
	}

	laptop.PostJSON("/admin/_profile/sessions/revoke-others", currentPassword("sai")).AssertUnprocessable()
	laptop.PostJSON("/admin/_profile/sessions/revoke-others", currentPassword(password)).AssertNoContent()
	phone.Get("/admin/_me").AssertUnauthorized()
	laptop.Get("/admin/_me").AssertOK()
	after := decode[tinoschema.SessionsResponse](t, laptop.Get("/admin/_profile/sessions").AssertOK().Body).Sessions
	if len(after) != 1 {
		t.Errorf("%d sessions after ending the others", len(after))
	}
}

func TestWithoutTheDatabaseDriverTheSessionListIsOff(t *testing.T) {
	c := newApp(t, profilePanel())
	makeUser(t, c, "admin@example.vn", true, false)
	signedIn(t, c, macChrome, password).Get("/admin/_profile/sessions").AssertNotFound()
}

func TestTheAccountMenuShowsTheRolesThePanelGives(t *testing.T) {
	roles := func(u *User) string {
		if u.IsAdmin {
			return "Chủ cửa hàng"
		}
		return ""
	}
	c := newApp(t, adminPanel().UserRoles(roles))
	makeUser(t, c, "admin@example.vn", true, false)
	me := signedIn(t, c, macChrome, password).Get("/admin/_me").AssertOK()
	assertSchema(t, "Me", me.Body)
	if got := decode[tinoschema.Me](t, me.Body).Roles; got != "Chủ cửa hàng" {
		t.Fatalf("roles %q", got)
	}
}

// One app per test: on PostgreSQL and MySQL each app holds its own transaction, and a second app writing the
// same user would wait for the first one's lock.
func TestWithoutUserRolesTheAccountMenuShowsNone(t *testing.T) {
	c := newApp(t, adminPanel())
	makeUser(t, c, "admin@example.vn", true, false)
	if body := signedIn(t, c, macChrome, password).Get("/admin/_me").AssertOK().Body; strings.Contains(body, "roles") {
		t.Fatalf("me %s", body)
	}
}

func TestAPanelWithoutAProfileHasNoProfileEndpoints(t *testing.T) {
	c := newApp(t)
	makeUser(t, c, "admin@example.vn", true, false)
	browser := signedIn(t, c, macChrome, password)
	browser.Get("/admin/_schema?page=profile").AssertNotFound()
	browser.PostJSON("/admin/_profile/2fa/setup", currentPassword(password)).AssertMethodNotAllowed()
}

func TestAProfileWithoutTwoStepSignInHasNoTwoFactorEndpoints(t *testing.T) {
	c := newApp(t, adminPanel().Profile(tinoleaf.NewProfile()))
	makeUser(t, c, "admin@example.vn", true, false)
	browser := signedIn(t, c, macChrome, password)
	browser.PostJSON("/admin/_profile/2fa/setup", currentPassword(password)).AssertNotFound()
	browser.PostJSON("/admin/_profile/2fa/confirm", codeBody("123456")).AssertNotFound()
	browser.PostJSON("/admin/_profile/2fa/recovery-codes", currentPassword(password)).AssertNotFound()
	browser.DeleteJSON("/admin/_profile/2fa", currentPassword(password)).AssertNotFound()
	browser.Get("/admin/_profile/sessions").AssertNotFound()
	browser.PostJSON("/admin/_profile/sessions/revoke-others", currentPassword(password)).AssertNotFound()
	// No panel offers it, so the sign-in asks no code.
	c.NewBrowser().PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
}
