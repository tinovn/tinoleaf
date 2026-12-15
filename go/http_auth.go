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
	// A new session id (no fixation); the remember cookie only when asked for.
	if err := auth.Login(r, user, in.Remember != nil && *in.Remember); err != nil {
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
	me, err := describe(auth.User[U](r))
	if err != nil {
		return web.Fail(err)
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
