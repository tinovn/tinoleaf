package tinoleaf_test

import (
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"slices"
	"testing"
	"time"

	"go.laravel.com/crypt"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

// totpSecret is the base32 secret the tests turn on; recoveryCode is the one recovery code they keep.
const (
	totpSecret   = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"
	recoveryCode = "7K3QD-M9XAB"
)

func totpStep() int64 { return time.Now().Unix() / 30 }

// totp is the code of totpSecret at step, written here from RFC 6238 so the test does not trust the code
// under test.
func totp(step int64) string {
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(totpSecret)
	if err != nil {
		panic(err)
	}
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, uint64(step))
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	return fmt.Sprintf("%06d", binary.BigEndian.Uint32(sum[offset:offset+4])&0x7fffffff%1_000_000)
}

// twoFactorPanels are the admin panel offering two-step sign-in, and the warehouse panel of the same users.
func twoFactorPanels() []tinoleaf.AnyPanel {
	return []tinoleaf.AnyPanel{adminPanel().Profile(tinoleaf.NewProfile().TwoFactor("Tiệm bánh Lá")), warehousePanel()}
}

// turnOn turns two-step sign-in on for u with totpSecret and recoveryCode, as confirming it would.
func turnOn(t *testing.T, c *laraveltest.Client, u *User) {
	t.Helper()
	ctx := c.Context()
	secret, err := crypt.EncryptString(ctx, totpSecret)
	if err != nil {
		t.Fatal(err)
	}
	hashed, err := hash.Make(ctx, recoveryCode)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	err = db.Table(tinoleaf.TwoFactorTable).Insert(ctx, db.Values{
		"user_id": u.AuthIdentifier(), "secret": secret, "recovery_codes": `["` + hashed + `"]`,
		"last_step": 0, "confirmed_at": now, "created_at": now, "updated_at": now,
	})
	if err != nil {
		t.Fatal(err)
	}
}

func codeBody(code string) map[string]any { return map[string]any{"code": code} }

func TestAUserWithoutTwoStepSignInSignsInWithThePassword(t *testing.T) {
	c := newApp(t, twoFactorPanels()...)
	makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	c.Get("/admin/_me").AssertOK()
}

func TestThePasswordAloneSignsNoOneInAndTheCodeFinishes(t *testing.T) {
	c := newApp(t, twoFactorPanels()...)
	turnOn(t, c, makeUser(t, c, "admin@example.vn", true, false))
	before := c.Get("/session-id").Body

	challenge := c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, true)).AssertOK().AssertCookieMissing("remember_web")
	assertSchema(t, "LoginChallengeResponse", challenge.Body)
	sameJSON(t, []byte(challenge.Body), []byte(`{"two_factor_required":true}`))
	c.Get("/admin/_me").AssertUnauthorized()
	waiting := c.Get("/session-id").Body
	if waiting == before {
		t.Errorf("the password step kept the session id")
	}

	c.PostJSON("/admin/_login/2fa", codeBody(totp(totpStep()))).AssertNoContent().AssertCookiePresent("remember_web")
	c.Get("/admin/_me").AssertOK()
	if c.Get("/session-id").Body == waiting {
		t.Errorf("signing in kept the session id")
	}
}

func TestACodeIsAcceptedOnce(t *testing.T) {
	c := newApp(t, twoFactorPanels()...)
	turnOn(t, c, makeUser(t, c, "admin@example.vn", true, false))
	now := totpStep()
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	c.PostJSON("/admin/_login/2fa", codeBody(totp(now))).AssertNoContent()

	other := c.NewBrowser()
	other.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	other.PostJSON("/admin/_login/2fa", codeBody(totp(now))).AssertUnprocessable().
		AssertInvalidMessage("code", "Mã xác thực không đúng hoặc đã được dùng.")
	other.Get("/admin/_me").AssertUnauthorized()
	// The next step's code still signs in.
	other.PostJSON("/admin/_login/2fa", codeBody(totp(now+1))).AssertNoContent()
	other.Get("/admin/_me").AssertOK()
}

func TestFiveWrongCodesDropTheSignIn(t *testing.T) {
	c := newApp(t, twoFactorPanels()...)
	turnOn(t, c, makeUser(t, c, "admin@example.vn", true, false))
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	window := []string{totp(totpStep() - 1), totp(totpStep()), totp(totpStep() + 1)}
	for n, tried := 0, 0; tried < 5; n++ {
		wrong := fmt.Sprintf("%06d", n)
		if slices.Contains(window, wrong) {
			continue
		}
		c.PostJSON("/admin/_login/2fa", codeBody(wrong)).AssertUnprocessable()
		tried++
	}
	c.PostJSON("/admin/_login/2fa", codeBody(totp(totpStep()))).AssertTooManyRequests()
	c.Get("/admin/_me").AssertUnauthorized()
}

func TestARecoveryCodeSignsInOnceInAnyCase(t *testing.T) {
	c := newApp(t, twoFactorPanels()...)
	turnOn(t, c, makeUser(t, c, "admin@example.vn", true, false))
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	c.PostJSON("/admin/_login/2fa", codeBody(" 7k3qd m9xab ")).AssertNoContent()
	c.Get("/admin/_me").AssertOK()

	other := c.NewBrowser()
	other.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	other.PostJSON("/admin/_login/2fa", codeBody(recoveryCode)).AssertUnprocessable()
	other.Get("/admin/_me").AssertUnauthorized()
}

func TestAUserLockedBetweenTheStepsIsNotSignedIn(t *testing.T) {
	c := newApp(t, twoFactorPanels()...)
	admin := makeUser(t, c, "admin@example.vn", true, false)
	turnOn(t, c, admin)
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	if _, err := model.Query[User]().Where("id", "=", admin.ID).Update(c.Context(), db.Values{"is_locked": true}); err != nil {
		t.Fatal(err)
	}
	c.PostJSON("/admin/_login/2fa", codeBody(totp(totpStep()))).AssertUnprocessable().
		AssertInvalidMessage("code", "Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.")
	c.Get("/admin/_me").AssertUnauthorized()
}

func TestACodeWithoutThePasswordStepIsRefused(t *testing.T) {
	c := newApp(t, twoFactorPanels()...)
	turnOn(t, c, makeUser(t, c, "admin@example.vn", true, false))
	c.PostJSON("/admin/_login/2fa", codeBody(totp(totpStep()))).AssertUnprocessable()
	c.Get("/admin/_me").AssertUnauthorized()
}

func TestEveryPanelOfTheAppAsksForTheCode(t *testing.T) {
	c := newApp(t, twoFactorPanels()...)
	turnOn(t, c, makeUser(t, c, "admin@example.vn", true, false))
	c.PostJSON("/warehouse/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	c.Get("/warehouse/_me").AssertUnauthorized()
	c.PostJSON("/warehouse/_login/2fa", codeBody(totp(totpStep()))).AssertNoContent()
	c.Get("/warehouse/_me").AssertOK()
}

func TestWithoutTwoStepSignInThereIsNoCodeEndpoint(t *testing.T) {
	c := newApp(t)
	// Only the page shell's GET answers there.
	c.PostJSON("/admin/_login/2fa", codeBody("123456")).AssertMethodNotAllowed()
}
