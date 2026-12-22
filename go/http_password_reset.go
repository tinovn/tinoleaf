package tinoleaf

import (
	"cmp"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/cache"
	"go.laravel.com/config"
	"go.laravel.com/hash"
	"go.laravel.com/mail"
	"go.laravel.com/rate"
	"go.laravel.com/str"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// _forgot-password and _reset-password, for a panel with Panel.PasswordReset (schema/v1/http-contract.md
// §4). _forgot-password gives the same 200 whatever the email, so it never tells whether an account
// exists. The cache keeps only an HMAC of the token, the link starts with APP_URL (never the request's
// Host), a token works once, and a reset never signs anyone in, so two-step sign-in still applies.

const (
	// resetTokenBytes is the random bytes of a token, written as 43 base64url characters.
	resetTokenBytes = 32
	// resetResendWindow: a new link for the same account waits this long after the last one; the answer
	// stays the same.
	resetResendWindow = time.Minute
	// rememberTokenLength is the length of a new remember token, as the framework makes them.
	rememberTokenLength = 60
)

var (
	// forgotIPLimit counts links asked for from one IP address (an IPv6 /64).
	forgotIPLimit = rate.Per(10, 15*time.Minute)
	// forgotEmailLimit counts links asked for one email, whoever asks.
	forgotEmailLimit = rate.Per(3, 15*time.Minute)
	// resetLimit counts resets tried from one IP address, and for one email.
	resetLimit = rate.Per(5, 15*time.Minute)
)

type forgotPasswordInput struct {
	Email *string `json:"email"`
}

type resetPasswordInput struct {
	Email                *string `json:"email"`
	Token                *string `json:"token"`
	Password             *string `json:"password"`
	PasswordConfirmation *string `json:"password_confirmation"`
}

// resetEntry is what the cache keeps for a link: the HMAC of the token (hex) and when it was made (Unix
// seconds).
type resetEntry struct {
	Hash    string `json:"hash"`
	Created int64  `json:"created"`
}

func resetEntryKey(panelID, userID string) string {
	return "tinoleaf:pwd_reset:" + panelID + ":" + userID
}

// resetUsers finds and updates users as auth.ModelUsers does: by the email column.
func resetUsers[U auth.Authenticatable]() auth.ModelUsers[U] { return auth.ModelUsers[U]{} }

// forgotPassword answers POST _forgot-password: it sends a link when the email belongs to a user who may
// use the panel and no link went out in the last minute. Every other case answers the same.
func (p *Panel[U]) forgotPassword(r *web.Request) *web.Response {
	if p.passwordReset == nil {
		return web.Fail(errNotFound)
	}
	// The same 500 for every email while the key is missing: no token is made or checked without it.
	if _, err := resetKey(r); err != nil {
		return web.Fail(err)
	}
	var in forgotPasswordInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	email := strings.TrimSpace(deref(in.Email))
	if email == "" {
		return p.fieldError("email", textEmailRequired.in(p.locale))
	}
	if !plausibleEmail(email) {
		return p.fieldError("email", textEmailInvalid.in(p.locale))
	}
	ip := ipKey(r.IP())
	account := loginRateKey(email)
	if _, err := rate.Attempt(r, fmt.Sprintf("tinoleaf:%s:pwd_forgot:ip:%s", p.id, ip), forgotIPLimit); err != nil {
		return web.Fail(err)
	}
	if _, err := rate.Attempt(r, fmt.Sprintf("tinoleaf:%s:pwd_forgot:email:%s", p.id, account), forgotEmailLimit); err != nil {
		return web.Fail(err)
	}

	// The email as typed, as _login looks it up: the app's users table decides how case is compared.
	user, err := resetUsers[U]().FindForLogin(r, email)
	if err != nil {
		return web.Fail(err)
	}
	if user != nil {
		allowed, err := p.allows(r, user)
		if err != nil {
			laravel.Report(r, err)
		} else if allowed {
			if err := p.sendResetLink(r, user); err != nil {
				// Only an existing account gets this far: the answer must not change.
				laravel.Report(r, fmt.Errorf("tinoleaf panel `%s`: sending a password reset link: %w", p.id, err))
			}
		}
	}
	return web.JSON(resetNotice(p.locale, textResetLinkSent))
}

// sendResetLink makes a token, keeps its HMAC, and sends the link to the email the account has (not the
// one typed).
func (p *Panel[U]) sendResetLink(r *web.Request, user *U) error {
	me, err := describe(user)
	if err != nil || me.Email == "" {
		return err
	}
	key := resetEntryKey(p.id, (*user).AuthIdentifier())
	now := time.Now().Unix()
	entry, ok, err := cache.Get[resetEntry](r, key)
	if err != nil {
		return err
	}
	if ok && now-entry.Created < int64(resetResendWindow/time.Second) {
		return nil
	}
	raw := make([]byte, resetTokenBytes)
	if _, err := rand.Read(raw); err != nil {
		return err
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	signature, err := resetSignature(r, p.id, token, me.Email)
	if err != nil {
		return err
	}
	ttl := p.passwordReset.ttlMinutes
	if err := cache.Put(r, key, resetEntry{Hash: hex.EncodeToString(signature), Created: now}, time.Duration(ttl)*time.Minute); err != nil {
		return err
	}

	base := cmp.Or(p.passwordReset.baseURL, config.From(r).App.URL)
	link := strings.TrimRight(base, "/") + p.path + "/reset-password?token=" + token + "&email=" + encodeComponent(me.Email)
	var sent error
	if send := p.passwordReset.sendUsing; send != nil {
		sent = send(r.Context(), user, link)
	} else {
		subject, body := passwordResetMail(p.locale, p.brand, me.Email, ttl, link)
		message := mail.Message{Subject: subject, Text: body}
		to := mail.Addr(me.Email)
		r.Background(func(ctx context.Context) error {
			return mail.To(to).Send(ctx, message)
		})
	}
	if sent != nil {
		if err := cache.Forget(r, key); err != nil {
			laravel.Report(r, fmt.Errorf("tinoleaf: deleting an unsent password reset token: %w", err))
		}
		return sent
	}
	return nil
}

// resetPassword answers POST _reset-password: a new password for the account of a link that is still
// valid. Every kind of bad link gives one 422 on token. Never signs in.
func (p *Panel[U]) resetPassword(r *web.Request) *web.Response {
	if p.passwordReset == nil {
		return web.Fail(errNotFound)
	}
	if _, err := resetKey(r); err != nil {
		return web.Fail(err)
	}
	minLength := p.passwordReset.minLength(p.profile)
	var in resetPasswordInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	if in.Password == nil || *in.Password == "" {
		return p.fieldError("password", textNewPasswordRequired.in(p.locale))
	}
	if utf8.RuneCountInString(*in.Password) < minLength {
		return p.fieldError("password", fmt.Sprintf(textNewPasswordTooShort.in(p.locale), minLength))
	}
	if len(*in.Password) > maxPasswordBytes {
		return p.fieldError("password", textNewPasswordTooLong.in(p.locale))
	}
	if in.PasswordConfirmation == nil || *in.PasswordConfirmation != *in.Password {
		return p.fieldError("password_confirmation", textPasswordConfirmationMismatch.in(p.locale))
	}

	email := strings.TrimSpace(deref(in.Email))
	token := strings.TrimSpace(deref(in.Token))
	// Taken before the token is checked, atomically, so parallel guesses cannot all pass.
	byIP := fmt.Sprintf("tinoleaf:%s:pwd_reset:ip:%s", p.id, ipKey(r.IP()))
	byEmail := fmt.Sprintf("tinoleaf:%s:pwd_reset:email:%s", p.id, loginRateKey(email))
	for _, key := range []string{byIP, byEmail} {
		if _, err := rate.Attempt(r, key, resetLimit); err != nil {
			return web.Fail(err)
		}
	}
	invalid := func() *web.Response { return p.fieldError("token", textResetLinkInvalid.in(p.locale)) }

	if email == "" || len(token) < 32 || len(token) > 128 {
		return invalid()
	}
	users := resetUsers[U]()
	user, err := users.FindForLogin(r, email)
	if err != nil {
		return web.Fail(err)
	}
	if user == nil {
		return invalid()
	}
	// Locked or moved out of the panel since the link went out: the link no longer works.
	allowed, err := p.allows(r, user)
	if err != nil {
		laravel.Report(r, err)
		return invalid()
	}
	if !allowed {
		return invalid()
	}
	key := resetEntryKey(p.id, (*user).AuthIdentifier())
	entry, ok, err := cache.Get[resetEntry](r, key)
	if err != nil {
		return web.Fail(err)
	}
	if !ok || entry.Hash == "" {
		return invalid()
	}
	me, err := describe(user)
	if err != nil {
		return web.Fail(err)
	}
	stored, _ := hex.DecodeString(entry.Hash)
	expected, err := resetSignature(r, p.id, token, me.Email)
	if err != nil {
		return web.Fail(err)
	}
	if !hmac.Equal(stored, expected) {
		return invalid()
	}
	// Of the requests that checked the token, only the one that spends it goes on; then the key goes.
	spent, err := cache.CompareAndSwap(r, key, entry, resetEntry{}, resetResendWindow)
	if err != nil {
		return web.Fail(err)
	}
	if !spent {
		return invalid()
	}
	if err := cache.Forget(r, key); err != nil {
		laravel.Report(r, err)
	}

	hashed, err := hash.From(r).Make(*in.Password)
	if err != nil {
		return web.Fail(err)
	}
	// The new hash ends every session and remember cookie of the user (the framework signs both with it).
	if err := users.UpdatePassword(r, user, hashed); err != nil {
		return web.Fail(err)
	}
	if err := users.UpdateRememberToken(r, user, str.Random(rememberTokenLength)); err != nil {
		return web.Fail(err)
	}
	r.Session().DestroyOtherSessions((*user).AuthIdentifier())
	if err := rate.Clear(r, byEmail); err != nil {
		return web.Fail(err)
	}
	return web.JSON(resetNotice(p.locale, textPasswordResetDone))
}

// resetKey is APP_KEY, which signs reset links: an error while it is missing or shorter than 32 characters.
// The start refuses a short key but lets a missing one through, so that key:generate can still run.
func resetKey(r *web.Request) (string, error) {
	key := config.From(r).App.Key
	if utf8.RuneCountInString(key) < 32 {
		return "", errors.New("tinoleaf: password reset links need an APP_KEY of at least 32 characters; run key:generate")
	}
	return key, nil
}

// resetSignature is HMAC-SHA256 with APP_KEY of "panel_id \n token \n email", the email in the form login
// counters use.
func resetSignature(r *web.Request, panelID, token, email string) ([]byte, error) {
	appKey, err := resetKey(r)
	if err != nil {
		return nil, err
	}
	mac := hmac.New(sha256.New, []byte(appKey))
	mac.Write([]byte(panelID + "\n" + token + "\n" + loginRateKey(email)))
	return mac.Sum(nil), nil
}

func resetNotice(locale Locale, title text) schema.ActionResult {
	return schema.ActionResult{Notification: schema.Notification{Status: schema.NotificationSuccess, Title: title.in(locale)}}
}

// plausibleEmail: one "@" with text on both sides, no whitespace or control characters, at most 254
// characters.
func plausibleEmail(email string) bool {
	local, domain, ok := strings.Cut(email, "@")
	return ok && local != "" && domain != "" && !strings.Contains(domain, "@") &&
		utf8.RuneCountInString(email) <= 254 &&
		!strings.ContainsFunc(email, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) })
}

// encodeComponent percent-encodes everything but A-Z a-z 0-9 - . _ ~, as PHP's rawurlencode, so every
// edition writes the same link.
func encodeComponent(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-' || c == '.' || c == '_' || c == '~' {
			b.WriteByte(c)
		} else {
			fmt.Fprintf(&b, "%%%02X", c)
		}
	}
	return b.String()
}
