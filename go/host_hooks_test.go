package tinoleaf_test

// Hooks for the host application: the TOTP secret cipher (Package.TOTPCipher), step-up VerifyTOTP, and the
// RequestContext that custom actions and Create/Update/Delete read. hookResource keeps the go/v0.2.6
// signatures of Create, Update, Delete and of action handlers: the hooks are added without changing them.

import (
	"context"
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
	"go.laravel.com/db/mysql"
	"go.laravel.com/db/postgres"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/inertia"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

// hookSeen is what a hook or an action sees of the request: [panel|user|roles|ip|port|request id].
func hookSeen(ctx context.Context) string {
	request, ok := tinoleaf.RequestContextFrom(ctx)
	if !ok {
		return "[none]"
	}
	port := "-"
	if request.Port != 0 {
		port = strconv.Itoa(int(request.Port))
	}
	return fmt.Sprintf("[%s|%s|%s|%s|%s|%s]", request.PanelID, request.UserID, request.UserRoles, request.IP, port, request.RequestID)
}

type hookCodeInput struct {
	Code string `json:"code"`
}

func hookAdmin(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }

// hookResource reports what its hooks and actions see; step-up answers with the result of VerifyTOTP.
func hookResource() *tinoleaf.Resource[Category, User] {
	stepUp := tinoleaf.NewHeaderActionWithInput[hookCodeInput, User]("step-up", "Xác thực lại").
		Field(tinoleaf.NewInputText("code", "Mã xác thực")).
		CanRun(hookAdmin).
		Handle(func(ctx tinoleaf.ActionContext[User], in hookCodeInput) (tinoleaf.ActionOutcome, error) {
			result, err := tinoleaf.VerifyTOTP(ctx, ctx.User, in.Code)
			if err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			return tinoleaf.ActionInfo(result.String()), nil
		})
	// Asks for a code, then fails whatever the answer (422 on code naming it), so its transaction rolls
	// back, as a handler that refuses a wrong code with an input error does.
	stepUpThenFail := tinoleaf.NewHeaderActionWithInput[hookCodeInput, User]("step-up-then-fail", "Xác thực rồi lỗi").
		Field(tinoleaf.NewInputText("code", "Mã xác thực")).
		CanRun(hookAdmin).
		Handle(func(ctx tinoleaf.ActionContext[User], in hookCodeInput) (tinoleaf.ActionOutcome, error) {
			result, err := tinoleaf.VerifyTOTP(ctx, ctx.User, in.Code)
			if err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			return tinoleaf.ActionOutcome{}, &web.InputError{Fields: validation.Errors{{Field: "code", Messages: []string{result.String()}}}}
		})
	// Asks for a code of another account than the signed-in one: refused with an error.
	stepUpForAnother := tinoleaf.NewHeaderActionWithInput[hookCodeInput, User]("step-up-for-another", "Xác thực người khác").
		Field(tinoleaf.NewInputText("code", "Mã xác thực")).
		CanRun(hookAdmin).
		Handle(func(ctx tinoleaf.ActionContext[User], in hookCodeInput) (tinoleaf.ActionOutcome, error) {
			other, err := model.Query[User]().Where("id", "!=", ctx.User.ID).First(ctx)
			if err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			result, err := tinoleaf.VerifyTOTP(ctx, &other, in.Code)
			if err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			return tinoleaf.ActionInfo(result.String()), nil
		})
	// A go/v0.2.6-style handler that reads the request context from its ActionContext.
	whoami := tinoleaf.NewHeaderAction[User]("whoami", "Tôi là ai").
		CanRun(hookAdmin).
		Handle(func(ctx tinoleaf.ActionContext[User]) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionInfo(hookSeen(ctx)), nil
		})
	return &tinoleaf.Resource[Category, User]{
		Slug: "audited", Icon: tinoschema.IconTag, Label: "mục", PluralLabel: "Mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EditAction().DeleteAction().
				HeaderAction(stepUp).HeaderAction(stepUpThenFail).HeaderAction(stepUpForAnother).HeaderAction(whoami)
		},
		Form: func(c *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Required())
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: hookAdmin, CanCreate: hookAdmin,
		CanView:   func(*Category) auth.Ability[User] { return hookAdmin },
		CanUpdate: func(*Category) auth.Ability[User] { return hookAdmin },
		CanDelete: func(*Category) auth.Ability[User] { return hookAdmin },
		// The go/v0.2.6 signatures, unchanged: the context is read from ctx, not passed.
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in categoryInput) (*Category, error) {
			c := Category{Name: in.Name + " " + hookSeen(ctx)}
			return &c, model.Create(ctx, &c)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, c *Category, in categoryInput) error {
			c.Name = in.Name + " " + hookSeen(ctx)
			return model.Save(ctx, c)
		}),
		Delete: func(ctx context.Context, _ *User, c *Category) error {
			audit := Category{Name: fmt.Sprintf("deleted %d %s", c.ID, hookSeen(ctx))}
			if err := model.Create(ctx, &audit); err != nil {
				return err
			}
			return model.Delete(ctx, c)
		},
	}
}

func hookPanel() *tinoleaf.Panel[User] {
	return tinoleaf.NewPanel[User]("admin").
		Access(viewPanel).
		UserRoles(func(u *User) string {
			if u.IsAdmin {
				return "Chủ cửa hàng"
			}
			return ""
		}).
		Profile(tinoleaf.NewProfile().TwoFactor("Tiệm bánh Lá")).
		Resource(hookResource())
}

// hookCipher seals the secret reversed behind a prefix naming its user, or fails as its mode says.
type hookCipher struct{ mode string }

func hookSealed(userID, secret string) string {
	runes := []rune(secret)
	slices.Reverse(runes)
	return "test-cipher:" + userID + ":" + string(runes)
}

func (c hookCipher) Encrypt(_ context.Context, userID, secret string) (string, error) {
	switch c.mode {
	case "fails-to-encrypt":
		return "", errors.New("the key service is down")
	case "hands-back-the-plain-secret":
		return secret, nil
	}
	return hookSealed(userID, secret), nil
}

func (c hookCipher) Decrypt(_ context.Context, userID, stored string) (string, error) {
	switch c.mode {
	case "fails-to-decrypt":
		return "", errors.New("the key service is down")
	case "decrypts-to-nothing":
		return "", nil // an empty key would make every code computable by anyone
	}
	reversed, ok := strings.CutPrefix(stored, "test-cipher:"+userID+":")
	if !ok {
		return "", errors.New("not sealed by this cipher for this user")
	}
	runes := []rune(reversed)
	slices.Reverse(runes)
	return string(runes), nil
}

// newHookApp starts the test app with hookPanel, cipher (nil for none), the cache store cacheStore and the
// trusted proxies. Step-up inside an action's transaction needs a cache store outside the database.
func newHookApp(t *testing.T, cipher tinoleaf.TOTPSecretCipher, cacheStore string, proxies ...string) *laraveltest.Client {
	t.Helper()
	pkg := tinoleaf.New(hookPanel())
	if cipher != nil {
		pkg = pkg.TOTPCipher(cipher)
	}
	return laraveltest.New(t, laravel.Options{
		Drivers:    []db.Driver{sqlite.Driver, postgres.Driver, mysql.Driver},
		Migrations: migrations,
		Packages:   []laravel.Package{pkg},
		Middleware: func(m *laravel.Middleware, _ *config.Config) {
			if len(proxies) > 0 {
				m.Proxies = proxies
			}
			m.Web.Append(auth.Session[User]{}, inertia.Middleware{})
		},
	}, laraveltest.Env(map[string]string{"DATABASE_URL": testDatabaseURL(), "BCRYPT_ROUNDS": "4", "CACHE_STORE": cacheStore}), laraveltest.RefreshDatabase)
}

// hookTwoFactorRow reads the two-step sign-in table as stored.
type hookTwoFactorRow struct {
	ID            int64
	UserID        string
	Secret        string
	RecoveryCodes *string
	LastStep      int64
	ConfirmedAt   *time.Time
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

func (hookTwoFactorRow) TableName() string { return tinoleaf.TwoFactorTable }

func hookRow(t *testing.T, c *laraveltest.Client, u *User) *hookTwoFactorRow {
	t.Helper()
	rows, err := model.Query[hookTwoFactorRow]().Where("user_id", "=", u.AuthIdentifier()).Get(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) == 0 {
		return nil
	}
	return &rows[0]
}

// hookTurnOn turns two-step sign-in on for u with totpSecret stored as stored.
func hookTurnOn(t *testing.T, c *laraveltest.Client, u *User, stored string) {
	t.Helper()
	now := time.Now()
	err := db.Table(tinoleaf.TwoFactorTable).Insert(c.Context(), db.Values{
		"user_id": u.AuthIdentifier(), "secret": stored, "last_step": 0, "confirmed_at": now, "created_at": now, "updated_at": now,
	})
	if err != nil {
		t.Fatal(err)
	}
}

// hookCodeOf is the code of a base32 secret at step (RFC 6238), written here so the test does not trust the
// code under test.
func hookCodeOf(secret string, step int64) string {
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(strings.ReplaceAll(secret, " ", ""))
	if err != nil {
		panic(err)
	}
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, uint64(step))
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	return fmt.Sprintf("%06d", binary.BigEndian.Uint32(sum[offset:offset+4])&0x7fffffff%1_000_000)
}

// hookWrongCodes are five codes outside the window of now, wrong whatever the clock does during the test.
func hookWrongCodes() []string {
	var window []string
	for delta := int64(-2); delta <= 2; delta++ {
		window = append(window, totp(totpStep()+delta))
	}
	var wrong []string
	for n := 0; len(wrong) < 5; n++ {
		if code := fmt.Sprintf("%06d", n); !slices.Contains(window, code) {
			wrong = append(wrong, code)
		}
	}
	return wrong
}

// hookNotification is the toast title of an action's answer.
func hookNotification(t *testing.T, body string) string {
	t.Helper()
	var result struct {
		Notification struct {
			Title string `json:"title"`
		} `json:"notification"`
	}
	if err := json.Unmarshal([]byte(body), &result); err != nil {
		t.Fatalf("%v: %s", err, body)
	}
	return result.Notification.Title
}

// hookAnswer runs the step-up action as u and returns VerifyTOTP's answer.
func hookAnswer(t *testing.T, c *laraveltest.Client, u *User, code string) string {
	t.Helper()
	res := c.ActingAs(u).PostJSON("/admin/_action/audited/step-up", map[string]any{"data": map[string]any{"code": code}}).AssertOK()
	return hookNotification(t, res.Body)
}

func hookSecretOf(t *testing.T, body string) string {
	t.Helper()
	var setup struct {
		Secret string `json:"secret"`
	}
	if err := json.Unmarshal([]byte(body), &setup); err != nil {
		t.Fatal(err)
	}
	return strings.ReplaceAll(setup.Secret, " ", "")
}

// --- TOTP secret cipher ---

func TestWithoutACipherTheSecretIsStillEncryptedWithTheAppKey(t *testing.T) {
	c := newHookApp(t, nil, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	secret := hookSecretOf(t, c.PostJSON("/admin/_profile/2fa/setup", map[string]any{"current_password": password}).AssertOK().Body)
	opened, err := crypt.DecryptString(c.Context(), hookRow(t, c, admin).Secret)
	if err != nil || opened != secret {
		t.Fatalf("stored secret opens to %q, %v; want the secret under APP_KEY", opened, err)
	}
}

func TestTheCipherSealsTheSecretAtSetupAndOpensItToCheckCodes(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	secret := hookSecretOf(t, c.PostJSON("/admin/_profile/2fa/setup", map[string]any{"current_password": password}).AssertOK().Body)
	row := hookRow(t, c, admin)
	if row.Secret != hookSealed(admin.AuthIdentifier(), secret) {
		t.Fatalf("stored %q, want the cipher's", row.Secret)
	}
	if _, err := crypt.DecryptString(c.Context(), row.Secret); err == nil {
		t.Fatal("the stored secret opens with APP_KEY")
	}
	now := totpStep()
	c.PostJSON("/admin/_profile/2fa/confirm", map[string]any{"code": hookCodeOf(secret, now)}).AssertOK()
	c.PostJSON("/admin/_logout", nil).AssertNoContent()

	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	c.Get("/admin/_me").AssertUnauthorized()
	c.PostJSON("/admin/_login/2fa", codeBody(hookCodeOf(secret, now+1))).AssertNoContent()
	c.Get("/admin/_me").AssertOK()
}

func TestAFailingEncryptStoresNothingAndLeavesSignInAsItWas(t *testing.T) {
	c := newHookApp(t, hookCipher{mode: "fails-to-encrypt"}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	c.PostJSON("/admin/_profile/2fa/setup", map[string]any{"current_password": password}).AssertStatus(500)
	if row := hookRow(t, c, admin); row != nil {
		t.Fatalf("stored %+v; want nothing, in plain text or otherwise", row)
	}
	c.PostJSON("/admin/_logout", nil).AssertNoContent()
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
}

func TestACipherThatHandsBackThePlainSecretIsRefused(t *testing.T) {
	c := newHookApp(t, hookCipher{mode: "hands-back-the-plain-secret"}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	c.PostJSON("/admin/_profile/2fa/setup", map[string]any{"current_password": password}).AssertStatus(500)
	if row := hookRow(t, c, admin); row != nil {
		t.Fatalf("stored %+v; want nothing", row)
	}
}

func TestAFailingDecryptRefusesTheSignInCode(t *testing.T) {
	c := newHookApp(t, hookCipher{mode: "fails-to-decrypt"}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	c.PostJSON("/admin/_login/2fa", codeBody(totp(totpStep()))).AssertStatus(500)
	c.Get("/admin/_me").AssertUnauthorized()
	if step := hookRow(t, c, admin).LastStep; step != 0 {
		t.Fatalf("last_step = %d; want no step used", step)
	}
}

func TestAFailingDecryptDoesNotConfirmASetup(t *testing.T) {
	c := newHookApp(t, hookCipher{mode: "fails-to-decrypt"}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertNoContent()
	secret := hookSecretOf(t, c.PostJSON("/admin/_profile/2fa/setup", map[string]any{"current_password": password}).AssertOK().Body)
	c.PostJSON("/admin/_profile/2fa/confirm", map[string]any{"code": hookCodeOf(secret, totpStep())}).AssertStatus(500)
	if row := hookRow(t, c, admin); row.ConfirmedAt != nil {
		t.Fatal("two-step sign-in turned on")
	}
}

func TestWithACipherASecretUnderTheAppKeyIsNotRead(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	turnOn(t, c, admin) // APP_KEY, as before the cipher
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	c.PostJSON("/admin/_login/2fa", codeBody(totp(totpStep()))).AssertStatus(500)
	c.Get("/admin/_me").AssertUnauthorized()
	// No fallback at step-up either.
	c.ActingAs(admin).PostJSON("/admin/_action/audited/step-up", map[string]any{"data": map[string]any{"code": totp(totpStep())}}).AssertStatus(500)
}

// --- Step-up: VerifyTOTP ---

func TestStepUpAcceptsARightCodeOnce(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	now := totpStep()
	for _, step := range []struct{ code, want string }{
		{totp(now), "verified"},
		{totp(now), "invalid"},
		{"", "invalid"},
		{recoveryCode, "invalid"}, // no recovery codes at step-up
		{totp(now + 1), "verified"},
	} {
		if got := hookAnswer(t, c, admin, step.code); got != step.want {
			t.Fatalf("code %q: %s, want %s", step.code, got, step.want)
		}
	}
}

func TestAUserWithoutTwoStepSignInIsNotEnrolled(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	if got := hookAnswer(t, c, admin, "123456"); got != "not_enrolled" {
		t.Fatalf("got %s", got)
	}
}

func TestStepUpRefusesAnotherAccountThanTheSignedInUser(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	other := makeUser(t, c, "other@example.vn", true, false)
	hookTurnOn(t, c, other, hookSealed(other.AuthIdentifier(), totpSecret))
	now := totpStep()
	c.ActingAs(admin).PostJSON("/admin/_action/audited/step-up-for-another", map[string]any{"data": map[string]any{"code": totp(now)}}).AssertStatus(500)
	if step := hookRow(t, c, other).LastStep; step != 0 {
		t.Fatalf("the other account's code was used: last_step = %d", step)
	}
	// The other account can still use that code itself.
	if got := hookAnswer(t, c, other, totp(now)); got != "verified" {
		t.Fatalf("got %s", got)
	}
}

func TestACodeUsedAtStepUpIsRefusedAtSignIn(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	now := totpStep()
	if got := hookAnswer(t, c, admin, totp(now)); got != "verified" {
		t.Fatalf("got %s", got)
	}
	browser := c.NewBrowser()
	browser.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	browser.PostJSON("/admin/_login/2fa", codeBody(totp(now))).AssertUnprocessable().
		AssertInvalidMessage("code", "Mã xác thực không đúng hoặc đã được dùng.")
	browser.PostJSON("/admin/_login/2fa", codeBody(totp(now+1))).AssertNoContent()
	browser.Get("/admin/_me").AssertOK()
}

func TestACodeUsedAtSignInIsRefusedAtStepUp(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	now := totpStep()
	browser := c.NewBrowser()
	browser.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	browser.PostJSON("/admin/_login/2fa", codeBody(totp(now))).AssertNoContent()
	if got := hookAnswer(t, c, admin, totp(now)); got != "invalid" {
		t.Fatalf("reused code: %s", got)
	}
	if got := hookAnswer(t, c, admin, totp(now+1)); got != "verified" {
		t.Fatalf("next code: %s", got)
	}
}

func TestWrongCodesAtStepUpLockTheSignIn(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	for _, wrong := range hookWrongCodes() {
		if got := hookAnswer(t, c, admin, wrong); got != "invalid" {
			t.Fatalf("wrong code: %s", got)
		}
	}
	if got := hookAnswer(t, c, admin, totp(totpStep())); got != "locked" {
		t.Fatalf("sixth code: %s", got)
	}
	browser := c.NewBrowser()
	browser.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	browser.PostJSON("/admin/_login/2fa", codeBody(totp(totpStep()))).AssertTooManyRequests()
	browser.Get("/admin/_me").AssertUnauthorized()
}

func TestWrongCodesAtSignInLockStepUp(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	browser := c.NewBrowser()
	browser.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	for _, wrong := range hookWrongCodes() {
		browser.PostJSON("/admin/_login/2fa", codeBody(wrong)).AssertUnprocessable()
	}
	if got := hookAnswer(t, c, admin, totp(totpStep())); got != "locked" {
		t.Fatalf("got %s", got)
	}
	if step := hookRow(t, c, admin).LastStep; step != 0 {
		t.Fatalf("last_step = %d; the right code was used", step)
	}
}

func TestStepUpWithAFailingDecryptIsAnErrorNotAnAnswer(t *testing.T) {
	c := newHookApp(t, hookCipher{mode: "fails-to-decrypt"}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	c.ActingAs(admin).PostJSON("/admin/_action/audited/step-up", map[string]any{"data": map[string]any{"code": totp(totpStep())}}).AssertStatus(500)
	if step := hookRow(t, c, admin).LastStep; step != 0 {
		t.Fatalf("last_step = %d", step)
	}
}

// hookFailingAnswer runs the failing step-up action as u and checks it failed with want.
func hookFailingAnswer(c *laraveltest.Client, u *User, code, want string) {
	c.ActingAs(u).PostJSON("/admin/_action/audited/step-up-then-fail", map[string]any{"data": map[string]any{"code": code}}).
		AssertUnprocessable().AssertInvalidMessage("code", want)
}

func TestCodesTriedByAFailingActionStillCount(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	for _, wrong := range hookWrongCodes() {
		hookFailingAnswer(c, admin, wrong, "invalid")
	}
	if got := hookAnswer(t, c, admin, totp(totpStep())); got != "locked" {
		t.Fatalf("got %s", got)
	}
}

func TestATimeStepUsedByAFailingActionStaysUsed(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	now := totpStep()
	// The action's transaction rolls back, and the used step with it; the panel marks it used again.
	hookFailingAnswer(c, admin, totp(now), "verified")
	if step := hookRow(t, c, admin).LastStep; step < now {
		t.Fatalf("last_step = %d, want at least %d", step, now)
	}
	if got := hookAnswer(t, c, admin, totp(now)); got != "invalid" {
		t.Fatalf("reused code at step-up: %s", got)
	}
	browser := c.NewBrowser()
	browser.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	browser.PostJSON("/admin/_login/2fa", codeBody(totp(now))).AssertUnprocessable()
	browser.Get("/admin/_me").AssertUnauthorized()
}

func TestTheDatabaseCacheStoreIsRefusedInsideATransaction(t *testing.T) {
	c := newHookApp(t, nil, "database")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	turnOn(t, c, admin)
	c.ActingAs(admin).PostJSON("/admin/_action/audited/step-up", map[string]any{"data": map[string]any{"code": totp(totpStep())}}).AssertStatus(500)
	if step := hookRow(t, c, admin).LastStep; step != 0 {
		t.Fatalf("last_step = %d; want no step used", step)
	}
}

func TestASecretThatDecryptsToNothingAcceptsNoCode(t *testing.T) {
	c := newHookApp(t, hookCipher{mode: "decrypts-to-nothing"}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	// With an empty key, this would be the right code.
	emptyKeyCode := hookCodeOf("", totpStep())
	c.PostJSON("/admin/_login", loginBody("admin@example.vn", password, false)).AssertOK()
	c.PostJSON("/admin/_login/2fa", codeBody(emptyKeyCode)).AssertStatus(500)
	c.Get("/admin/_me").AssertUnauthorized()
	c.ActingAs(admin).PostJSON("/admin/_action/audited/step-up", map[string]any{"data": map[string]any{"code": emptyKeyCode}}).AssertStatus(500)
	if step := hookRow(t, c, admin).LastStep; step != 0 {
		t.Fatalf("last_step = %d", step)
	}
}

func TestOutsideAPanelRequestThereIsNoContextAndNoStepUp(t *testing.T) {
	c := newHookApp(t, hookCipher{}, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	hookTurnOn(t, c, admin, hookSealed(admin.AuthIdentifier(), totpSecret))
	if _, ok := tinoleaf.RequestContextFrom(c.Context()); ok {
		t.Fatal("a request context outside a request")
	}
	result, err := tinoleaf.VerifyTOTP(c.Context(), admin, totp(totpStep()))
	if err == nil || result == tinoleaf.TOTPVerified {
		t.Fatalf("VerifyTOTP outside a panel request = %v, %v; want an error", result, err)
	}
	if step := hookRow(t, c, admin).LastStep; step != 0 {
		t.Fatalf("last_step = %d", step)
	}
	// The zero value is never a pass.
	if tinoleaf.TOTPResult(0) == tinoleaf.TOTPVerified {
		t.Fatal("the zero TOTPResult is TOTPVerified")
	}
}

// --- Request context ---

func hookWhoami(t *testing.T, c *laraveltest.Client, u *User, ip, forwardedFor string) string {
	t.Helper()
	client := c.ActingAs(u).WithIP(ip).WithHeader("X-Request-Id", "req-42")
	if forwardedFor != "" {
		client = client.WithHeader("X-Forwarded-For", forwardedFor)
	}
	return hookNotification(t, client.PostJSON("/admin/_action/audited/whoami", map[string]any{}).AssertOK().Body)
}

func TestAnActionSeesTheDirectClientAndIgnoresForwardedHeaders(t *testing.T) {
	c := newHookApp(t, nil, "memory")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	want := "[admin|" + admin.AuthIdentifier() + "|Chủ cửa hàng|198.51.100.7|1234|req-42]"
	if got := hookWhoami(t, c, admin, "198.51.100.7", ""); got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
	// No proxy is trusted: a client's own X-Forwarded-For changes nothing.
	if got := hookWhoami(t, c, admin, "198.51.100.7", "203.0.113.7:54321"); got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}

func TestBehindATrustedProxyAnActionSeesTheForwardedClientAndPort(t *testing.T) {
	c := newHookApp(t, nil, "memory", "10.0.0.0/8")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	id := admin.AuthIdentifier()
	for _, tc := range []struct{ ip, forwardedFor, want string }{
		{"10.0.0.1", "198.51.100.9, 203.0.113.7:54321", "[admin|" + id + "|Chủ cửa hàng|203.0.113.7|54321|req-42]"},
		// The proxy wrote no port: none, never the proxy's own.
		{"10.0.0.1", "203.0.113.7", "[admin|" + id + "|Chủ cửa hàng|203.0.113.7|-|req-42]"},
		// A peer that is not a trusted proxy: its X-Forwarded-For is dropped.
		{"198.51.100.50", "203.0.113.7:54321", "[admin|" + id + "|Chủ cửa hàng|198.51.100.50|1234|req-42]"},
	} {
		if got := hookWhoami(t, c, admin, tc.ip, tc.forwardedFor); got != tc.want {
			t.Errorf("peer %s, X-Forwarded-For %q: got %s, want %s", tc.ip, tc.forwardedFor, got, tc.want)
		}
	}
}

func TestCreateUpdateAndDeleteHooksSeeTheRequest(t *testing.T) {
	c := newHookApp(t, nil, "memory", "10.0.0.0/8")
	admin := makeUser(t, c, "admin@example.vn", true, false)
	seen := "[admin|" + admin.AuthIdentifier() + "|Chủ cửa hàng|203.0.113.7|54321|req-7]"
	proxied := c.ActingAs(admin).WithIP("10.0.0.1").WithHeader("X-Forwarded-For", "203.0.113.7:54321").WithHeader("X-Request-Id", "req-7")

	created := proxied.PostJSON("/admin/_records/audited", map[string]any{"name": "Bánh mì"}).AssertStatus(201)
	var saved struct {
		Key string `json:"key"`
	}
	if err := json.Unmarshal([]byte(created.Body), &saved); err != nil {
		t.Fatal(err)
	}
	record, err := model.Find[Category](c.Context(), saved.Key)
	if err != nil || record.Name != "Bánh mì "+seen {
		t.Fatalf("created %+v, %v", record, err)
	}

	proxied.PatchJSON("/admin/_records/audited/"+saved.Key, map[string]any{"name": "Bánh ngọt"}).AssertOK()
	if record, err = model.Find[Category](c.Context(), saved.Key); err != nil || record.Name != "Bánh ngọt "+seen {
		t.Fatalf("updated %+v, %v", record, err)
	}

	proxied.DeleteJSON("/admin/_records/audited/" + saved.Key).AssertNoContent()
	left, err := model.Query[Category]().Get(c.Context())
	if err != nil || len(left) != 1 || left[0].Name != "deleted "+saved.Key+" "+seen {
		t.Fatalf("left %+v, %v", left, err)
	}
}
