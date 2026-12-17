package tinoleaf

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// The profile endpoints {path}/_profile/*, for a panel with a Profile: change password, two-step sign-in,
// signed-in sessions. Each request that weakens or resets the account's security asks for the current
// password again, counted per user (schema/v1/http-contract.md §4).

// maxPasswordBytes is bcrypt's limit: bytes past it would be ignored.
const maxPasswordBytes = 72

var (
	// currentPasswordLimit counts current-password checks of one user: someone at an unlocked screen
	// cannot guess it.
	currentPasswordLimit = rate.Per(5, 15*time.Minute)
	// confirmLimit counts the codes tried for one user while turning two-step sign-in on.
	confirmLimit = rate.Per(5, 5*time.Minute)
)

type currentPasswordInput struct {
	CurrentPassword *string `json:"current_password"`
}

type passwordChangeInput struct {
	CurrentPassword      *string `json:"current_password"`
	Password             *string `json:"password"`
	PasswordConfirmation *string `json:"password_confirmation"`
}

type twoFactorConfirmInput struct {
	Code *string `json:"code"`
}

// fieldError is a 422 for one field with one of Tinoleaf's messages.
func (p *Panel[U]) fieldError(field, message string) *web.Response {
	return web.Fail(&web.InputError{Fields: validation.Errors{{Field: field, Messages: []string{message}}}})
}

// checkCurrentPassword refuses with 422 unless password is the user's current password, and with 429 past
// five wrong tries. It returns nil when the password is right.
func (p *Panel[U]) checkCurrentPassword(r *web.Request, userID string, password *string) *web.Response {
	if password == nil || *password == "" {
		return p.fieldError("current_password", textCurrentPasswordRequired.in(p.locale))
	}
	counter := fmt.Sprintf("tinoleaf:%s:profile:password:%s", p.id, userID)
	if _, err := rate.Attempt(r, counter, currentPasswordLimit); err != nil {
		return web.Fail(err)
	}
	if !auth.CheckPassword(r, *password) {
		return p.fieldError("current_password", textCurrentPasswordWrong.in(p.locale))
	}
	if err := rate.Clear(r, counter); err != nil {
		return web.Fail(err)
	}
	return nil
}

// profileCapabilities is what the profile page offers user, for _schema?page=profile.
func (p *Panel[U]) profileCapabilities(r *web.Request, user *U) (*schema.ProfileCapabilities, error) {
	twoFactor := p.profile.twoFactorIssuer != ""
	enabled := false
	var codesLeft *int
	if twoFactor {
		row, err := twoFactorEnabled(r, (*user).AuthIdentifier())
		if err != nil {
			return nil, err
		}
		if row != nil {
			enabled = true
			left, err := row.recoveryCodesLeft()
			if err != nil {
				return nil, err
			}
			codesLeft = &left
		}
	}
	return &schema.ProfileCapabilities{
		ChangePassword:    true,
		PasswordMinLength: p.profile.passwordMinLength,
		TwoFactor:         twoFactor,
		TwoFactorEnabled:  enabled,
		RecoveryCodesLeft: codesLeft,
		Sessions:          p.sessionsListed(r),
	}, nil
}

// sessionsListed: sessions are listed only when the panel asks and the app keeps them in its database.
func (p *Panel[U]) sessionsListed(r *web.Request) bool {
	return p.profile.sessions && config.From(r).Session.Driver == "database"
}

// changePassword answers POST _profile/password: a new password after the current one. The framework then
// gives this session a new id and ends the user's other sessions and remember cookies.
func (p *Panel[U]) changePassword(r *web.Request) *web.Response {
	user := auth.User[U](r)
	var in passwordChangeInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	if in.Password == nil || *in.Password == "" {
		return p.fieldError("password", textNewPasswordRequired.in(p.locale))
	}
	if utf8.RuneCountInString(*in.Password) < p.profile.passwordMinLength {
		return p.fieldError("password", fmt.Sprintf(textNewPasswordTooShort.in(p.locale), p.profile.passwordMinLength))
	}
	if len(*in.Password) > maxPasswordBytes {
		return p.fieldError("password", textNewPasswordTooLong.in(p.locale))
	}
	if in.PasswordConfirmation == nil || *in.PasswordConfirmation != *in.Password {
		return p.fieldError("password_confirmation", textPasswordConfirmationMismatch.in(p.locale))
	}
	if refused := p.checkCurrentPassword(r, (*user).AuthIdentifier(), in.CurrentPassword); refused != nil {
		return refused
	}
	if err := auth.UpdatePassword(r, *in.Password); err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}

// twoFactorSetup answers POST _profile/2fa/setup: a new secret, not on until a first code confirms it.
// Replaces a secret that was never confirmed; 422 while two-step sign-in is on.
func (p *Panel[U]) twoFactorSetup(r *web.Request) *web.Response {
	if p.profile.twoFactorIssuer == "" {
		return web.Fail(errNotFound)
	}
	user := auth.User[U](r)
	var in currentPasswordInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()
	if row, err := twoFactorEnabled(r, userID); err != nil {
		return web.Fail(err)
	} else if row != nil {
		return p.fieldError("code", textTwoFactorAlreadyOn.in(p.locale))
	}
	if refused := p.checkCurrentPassword(r, userID, in.CurrentPassword); refused != nil {
		return refused
	}
	secret, err := startTwoFactor(r, p.totpCipher, userID)
	if err != nil {
		return web.Fail(err)
	}
	me, err := describe(user)
	if err != nil {
		return web.Fail(err)
	}
	qr, err := qrSVGDataURL(otpauthURI(p.profile.twoFactorIssuer, me.Email, secret))
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.TwoFactorSetupResponse{QRSVGDataURL: qr, Secret: groupedSecret(secret)})
}

// twoFactorConfirm answers POST _profile/2fa/confirm: the first code from the app turns two-step sign-in on
// and gives the recovery codes, shown once.
func (p *Panel[U]) twoFactorConfirm(r *web.Request) *web.Response {
	if p.profile.twoFactorIssuer == "" {
		return web.Fail(errNotFound)
	}
	user := auth.User[U](r)
	var in twoFactorConfirmInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	code := ""
	if in.Code != nil {
		code = strings.TrimSpace(*in.Code)
	}
	if code == "" {
		return p.fieldError("code", textTwoFactorCodeRequired.in(p.locale))
	}
	userID := (*user).AuthIdentifier()
	row, err := twoFactorOf(r, userID)
	if err != nil {
		return web.Fail(err)
	}
	if row == nil || row.ConfirmedAt != nil {
		return p.fieldError("code", textTwoFactorSetupMissing.in(p.locale))
	}
	counter := fmt.Sprintf("tinoleaf:%s:2fa:confirm:%s", p.id, userID)
	if _, err := rate.Attempt(r, counter, confirmLimit); err != nil {
		return web.Fail(err)
	}
	step, err := row.matchingStep(r, p.totpCipher, code)
	if err != nil {
		return web.Fail(err)
	}
	accepted := false
	if step != 0 {
		if accepted, err = row.useStep(r, step); err != nil {
			return web.Fail(err)
		}
	}
	if !accepted {
		return p.fieldError("code", textTwoFactorCodeWrong.in(p.locale))
	}
	if err := rate.Clear(r, counter); err != nil {
		return web.Fail(err)
	}
	codes, err := row.newRecoveryCodes(r)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.RecoveryCodesResponse{RecoveryCodes: codes})
}

// recoveryCodes answers POST _profile/2fa/recovery-codes: eight new recovery codes; the old ones stop
// working.
func (p *Panel[U]) recoveryCodes(r *web.Request) *web.Response {
	if p.profile.twoFactorIssuer == "" {
		return web.Fail(errNotFound)
	}
	user := auth.User[U](r)
	var in currentPasswordInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()
	row, err := twoFactorEnabled(r, userID)
	if err != nil {
		return web.Fail(err)
	}
	if row == nil {
		return p.fieldError("code", textTwoFactorOff.in(p.locale))
	}
	if refused := p.checkCurrentPassword(r, userID, in.CurrentPassword); refused != nil {
		return refused
	}
	codes, err := row.newRecoveryCodes(r)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.RecoveryCodesResponse{RecoveryCodes: codes})
}

// twoFactorDisable answers DELETE _profile/2fa: turns two-step sign-in off.
func (p *Panel[U]) twoFactorDisable(r *web.Request) *web.Response {
	if p.profile.twoFactorIssuer == "" {
		return web.Fail(errNotFound)
	}
	user := auth.User[U](r)
	var in currentPasswordInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()
	if refused := p.checkCurrentPassword(r, userID, in.CurrentPassword); refused != nil {
		return refused
	}
	if _, err := removeTwoFactor(r, userID); err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}

type sessionRow struct {
	ID           string    `db:"id"`
	IPAddress    *string   `db:"ip_address"`
	UserAgent    *string   `db:"user_agent"`
	LastActivity time.Time `db:"last_activity"`
}

// sessions answers GET _profile/sessions: the user's live sessions, newest first, at most 100.
func (p *Panel[U]) sessions(r *web.Request) *web.Response {
	if !p.sessionsListed(r) {
		return web.Fail(errNotFound)
	}
	user := auth.User[U](r)
	cfg := config.From(r)
	ctx := r.Context()
	if cfg.Session.Connection != "" {
		ctx = db.Connection(ctx, cfg.Session.Connection)
	}
	rows, err := db.Table(cfg.Session.Table).
		Select("id", "ip_address", "user_agent", "last_activity").
		Where("user_id", "=", (*user).AuthIdentifier()).
		Where("last_activity", ">=", time.Now().Add(-cfg.Session.Lifetime)).
		OrderByDesc("last_activity").
		Limit(100).
		Get[sessionRow](ctx)
	if err != nil {
		return web.Fail(err)
	}
	current := r.Session().ID()
	items := make([]schema.SessionItem, 0, len(rows))
	for _, row := range rows {
		item := schema.SessionItem{
			ID:           sessionDigest(cfg.App.Key, row.ID),
			Device:       device(deref(row.UserAgent), p.locale),
			IP:           deref(row.IPAddress),
			LastActiveAt: row.LastActivity.UTC().Format(time.RFC3339),
			Current:      row.ID == current,
		}
		items = append(items, item)
	}
	return web.JSON(schema.SessionsResponse{Sessions: items})
}

// revokeOtherSessions answers POST _profile/sessions/revoke-others: ends every other session and remember
// cookie of the user, as Laravel's logoutOtherDevices does: the password is stored again with a new hash.
func (p *Panel[U]) revokeOtherSessions(r *web.Request) *web.Response {
	if !p.profile.sessions {
		return web.Fail(errNotFound)
	}
	user := auth.User[U](r)
	var in currentPasswordInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	if refused := p.checkCurrentPassword(r, (*user).AuthIdentifier(), in.CurrentPassword); refused != nil {
		return refused
	}
	if err := auth.UpdatePassword(r, *in.CurrentPassword); err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// sessionDigest is what the browser sees instead of a session id: HMAC-SHA256 with the app key, 32 hex
// characters.
func sessionDigest(key, sessionID string) string {
	mac := hmac.New(sha256.New, []byte(key))
	mac.Write([]byte("tinoleaf-session:"))
	mac.Write([]byte(sessionID))
	return hex.EncodeToString(mac.Sum(nil)[:16])
}

// device is "Chrome trên macOS" from a user agent: the browser and the system, or a plain word when unknown.
func device(userAgent string, locale Locale) string {
	pick := func(pairs [][2]string) string {
		for _, pair := range pairs {
			if strings.Contains(userAgent, pair[0]) {
				return pair[1]
			}
		}
		return ""
	}
	browser := pick([][2]string{{"Edg/", "Edge"}, {"OPR/", "Opera"}, {"Firefox/", "Firefox"}, {"Chrome/", "Chrome"}, {"Safari/", "Safari"}})
	system := pick([][2]string{{"iPhone", "iOS"}, {"iPad", "iPadOS"}, {"Android", "Android"}, {"Windows", "Windows"}, {"Mac OS X", "macOS"}, {"Linux", "Linux"}})
	unknown := textUnknownBrowser.in(locale)
	on := textOn.in(locale)
	switch {
	case browser != "" && system != "":
		return browser + " " + on + " " + system
	case browser != "":
		return browser
	case system != "":
		return unknown + " " + on + " " + system
	default:
		return unknown
	}
}
