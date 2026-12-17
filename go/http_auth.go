package tinoleaf

import (
	json "encoding/json/v2"
	"fmt"
	"net/netip"
	"strings"
	"time"
	"unicode"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/model"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"golang.org/x/text/unicode/norm"

	"github.com/tinovn/tinoleaf/go/fold"
	"github.com/tinovn/tinoleaf/go/schema"
)

// loginInput is the body of POST {path}/_login. Every field is optional here so that a missing one gets
// Tinoleaf's message in the panel's language instead of the framework's English one.
type loginInput struct {
	Email    *string `json:"email"`
	Password *string `json:"password"`
	Remember *bool   `json:"remember"`
}

var (
	// ipLimit counts sign-ins of one IP address (an IPv6 /64) over every account.
	ipLimit = rate.Per(20, 15*time.Minute)
	// accountIPLimit counts sign-ins of one account from one IP address, as in Laravel's starter kits:
	// someone elsewhere who only knows the email cannot lock its owner out.
	accountIPLimit = rate.Per(5, 15*time.Minute)
	// accountLimit counts sign-ins of one account from every IP address: a wide ceiling against guessing
	// spread over many addresses, high enough that one person cannot reach it by mistake.
	accountLimit = rate.Per(50, time.Hour)
)

// login signs a user in. The order is part of the contract (schema/v1/http-contract.md §4): take an
// attempt by IP, by account and IP, and by account; check the password without keeping a session; check
// Access and LoginGuard; only then keep the session. Every refusal gives the same 422, so the answer does
// not tell whether an account exists or may use the panel, and a session the app already had is kept.
func (p *Panel[U]) login(r *web.Request) *web.Response {
	var in loginInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	email := ""
	if in.Email != nil {
		email = strings.TrimSpace(*in.Email)
	}
	var missing validation.Errors
	if email == "" {
		missing.Add("email", textEmailRequired.in(p.locale))
	}
	if in.Password == nil || *in.Password == "" {
		missing.Add("password", textPasswordRequired.in(p.locale))
	}
	if len(missing) > 0 {
		return web.Fail(&web.InputError{Fields: missing})
	}

	// Attempts are taken before the password check, atomically, so parallel requests cannot all pass a
	// read-only check before any failure is counted. A refusal keeps them all; a success clears the
	// account's (the IP's stays taken).
	account := loginRateKey(email)
	ip := ipKey(r.IP())
	byIP := fmt.Sprintf("tinoleaf:%s:login:ip:%s", p.id, ip)
	byAccountIP := fmt.Sprintf("tinoleaf:%s:login:account-ip:%s|%s", p.id, account, ip)
	byAccount := fmt.Sprintf("tinoleaf:%s:login:account:%s", p.id, account)
	for _, take := range []struct {
		key   string
		limit rate.Limit
	}{{byIP, ipLimit}, {byAccountIP, accountIPLimit}, {byAccount, accountLimit}} {
		if _, err := rate.Attempt(r, take.key, take.limit); err != nil {
			return web.Fail(err)
		}
	}

	// The email as typed (trimmed): the app's users table decides how case is compared.
	user, err := auth.Validate[U](r, email, *in.Password)
	if err != nil {
		return web.Fail(err)
	}
	if user != nil {
		allowed, err := p.allows(r, user)
		if err != nil {
			// A policy that fails instead of refusing gets the same answer as a refusal: a 404 or 500 here
			// would tell that the password was right.
			laravel.Report(r, err)
			allowed = false
		}
		if !allowed {
			user = nil
		}
	}
	if user == nil {
		failed := validation.Errors{{Field: "email", Messages: []string{textLoginFailed.in(p.locale)}}}
		return web.Fail(&web.InputError{Fields: failed})
	}

	for _, key := range []string{byAccountIP, byAccount} {
		if err := rate.Clear(r, key); err != nil {
			return web.Fail(err)
		}
	}
	remember := in.Remember != nil && *in.Remember
	if p.twoFactorOn() {
		row, err := twoFactorEnabled(r, (*user).AuthIdentifier())
		if err != nil {
			return web.Fail(err)
		}
		if row != nil {
			// Not signed in yet: a new session id, and the sign-in waits in it for the code.
			r.Session().Regenerate()
			r.Session().Put(pendingTwoFactorKey(p.id), pendingTwoFactor{
				UserID:    (*user).AuthIdentifier(),
				Remember:  remember,
				ExpiresAt: time.Now().Add(5 * time.Minute).Unix(),
			})
			return web.JSON(schema.LoginChallengeResponse{TwoFactorRequired: true})
		}
	}
	// A new session id (no fixation); the remember cookie only when asked for.
	if err := auth.Login(r, user, remember); err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}

// pendingTwoFactor is a sign-in whose password was right, waiting for its code, kept in the session for
// five minutes.
type pendingTwoFactor struct {
	UserID    string `json:"user_id"`
	Remember  bool   `json:"remember"`
	ExpiresAt int64  `json:"expires_at"`
}

func pendingTwoFactorKey(panelID string) string { return "tinoleaf." + panelID + ".pending_2fa" }

// twoFactorLimit counts the codes tried for one account, or from one IP address, while signing in or in
// VerifyTOTP.
var twoFactorLimit = rate.Per(5, 5*time.Minute)

// twoFactorCounters are the counters of codes tried on the panel panelID, from the address ip and for the
// account userID: the second step of the sign-in and VerifyTOTP take from the same two.
func twoFactorCounters(panelID, userID, ip string) (byIP, byAccount string) {
	return fmt.Sprintf("tinoleaf:%s:2fa:ip:%s", panelID, ipKey(ip)), fmt.Sprintf("tinoleaf:%s:2fa:account:%s", panelID, userID)
}

// twoFactorLoginInput is the body of POST {path}/_login/2fa: a 6-digit code from the app, or one recovery code.
type twoFactorLoginInput struct {
	Code *string `json:"code"`
}

// loginTwoFactor is the second step of a sign-in: a code from the app (each time step once) or a recovery
// code (each once). Five tries per account and per IP address in five minutes; past them the waiting
// sign-in is dropped and the password is asked again. Access and LoginGuard are checked again, since the
// user may have been locked in between.
func (p *Panel[U]) loginTwoFactor(r *web.Request) *web.Response {
	var in twoFactorLoginInput
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	refuse := func(message text) *web.Response {
		failed := validation.Errors{{Field: "code", Messages: []string{message.in(p.locale)}}}
		return web.Fail(&web.InputError{Fields: failed})
	}
	sess := r.Session()
	key := pendingTwoFactorKey(p.id)
	pending, ok := sess.Value[pendingTwoFactor](key)
	if !ok || pending.ExpiresAt <= time.Now().Unix() {
		sess.Forget(key)
		return refuse(textTwoFactorExpired)
	}
	code := ""
	if in.Code != nil {
		code = strings.TrimSpace(*in.Code)
	}
	if code == "" {
		return refuse(textTwoFactorCodeRequired)
	}
	byIP, byAccount := twoFactorCounters(p.id, pending.UserID, r.IP())
	for _, counter := range []string{byIP, byAccount} {
		if _, err := rate.Attempt(r, counter, twoFactorLimit); err != nil {
			sess.Forget(key)
			return web.Fail(err)
		}
	}

	// The query auth.ModelUsers.Find runs; later requests load the user through the app's own Users.
	found, err := model.Find[U](r, pending.UserID)
	user, err := auth.Found(&found, err)
	if err != nil {
		return web.Fail(err)
	}
	if user != nil {
		allowed, err := p.allows(r, user)
		if err != nil {
			laravel.Report(r, err)
			allowed = false
		}
		if !allowed {
			user = nil
		}
	}
	row, err := twoFactorEnabled(r, pending.UserID)
	if err != nil {
		return web.Fail(err)
	}
	// Gone, locked, or two-step sign-in turned off since the password: sign in again.
	if user == nil || row == nil {
		sess.Forget(key)
		return refuse(textTwoFactorExpired)
	}
	accepted := false
	if isRecoveryCode(code) {
		accepted, err = row.useRecoveryCode(r, code)
	} else {
		var step int64
		if step, err = row.matchingStep(r, p.totpCipher, code); err == nil && step != 0 {
			accepted, err = row.useStep(r, step)
		}
	}
	if err != nil {
		return web.Fail(err)
	}
	if !accepted {
		return refuse(textTwoFactorCodeWrong)
	}
	sess.Forget(key)
	if err := rate.Clear(r, byAccount); err != nil {
		return web.Fail(err)
	}
	if err := auth.Login(r, user, pending.Remember); err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}

// ipKey is the address an IP counter is kept for: an IPv4 address, or the /64 of an IPv6 one, since one
// machine usually holds a whole /64.
// loginRateKey is the account a sign-in attempt counts against: the email in compatibility form, without
// marks, in lower case. "ADMIN@x", "ádmin@x", "a\u0301dmin@x" and full-width "ａｄｍｉｎ@x" share one counter:
// a users table whose collation ignores case, accents and width (MySQL utf8mb4_0900_ai_ci) finds one user
// for all of them, so separate counters would multiply the guesses allowed.
func loginRateKey(email string) string {
	kept := strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		return r
	}, norm.NFKD.String(email))
	return fold.Fold(kept)
}

func ipKey(ip string) string {
	addr, err := netip.ParseAddr(ip)
	if err != nil {
		return ip
	}
	addr = addr.Unmap()
	if addr.Is4() {
		return addr.String()
	}
	s := addr.As16()
	return fmt.Sprintf("%x:%x:%x:%x::/64",
		uint16(s[0])<<8|uint16(s[1]), uint16(s[2])<<8|uint16(s[3]),
		uint16(s[4])<<8|uint16(s[5]), uint16(s[6])<<8|uint16(s[7]))
}

// logout signs out, clears the session and gives it a new id and CSRF token. Open to guests: it changes
// nothing they could use.
func (p *Panel[U]) logout(r *web.Request) *web.Response {
	if err := auth.Logout(r); err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}

// me describes the signed-in user (the access middleware has let only one through).
func (p *Panel[U]) me(r *web.Request) *web.Response {
	user := auth.User[U](r)
	me, err := describe(user)
	if err != nil {
		return web.Fail(err)
	}
	if p.userRoles != nil {
		me.Roles = strings.TrimSpace(p.userRoles(user))
	}
	return web.JSON(me)
}

// describe gives the user's auth id as text, its email field and its name field, else the email.
func describe[U auth.Authenticatable](user *U) (schema.Me, error) {
	raw, err := json.Marshal(user)
	if err != nil {
		return schema.Me{}, err
	}
	var fields map[string]any
	if err := json.Unmarshal(raw, &fields); err != nil {
		return schema.Me{}, err
	}
	text := func(name string) string {
		s, _ := fields[name].(string)
		return s
	}
	me := schema.Me{ID: (*user).AuthIdentifier(), Email: text("email"), Name: text("name")}
	if me.Name == "" {
		me.Name = me.Email
	}
	return me, nil
}
