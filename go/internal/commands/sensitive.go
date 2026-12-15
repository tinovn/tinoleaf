package commands

import (
	"slices"
	"strings"
	"unicode"
)

// Reason is why a field stays out of generated code: keys and timestamps, credentials, what grants access,
// money the user holds and personal data. The list errs on the side of leaving out: the generated file
// lists every field it left out, so that a developer who is sure adds it by hand.
type Reason int

const (
	ReasonNone Reason = iota
	ReasonJSONSkip
	ReasonSetByApp
	ReasonCredential
	ReasonGrantsAccess
	ReasonMoney
	ReasonPersonal
)

// Text is the reason as the generated file and the command's output write it.
func (r Reason) Text(lang Lang) string {
	switch r {
	case ReasonJSONSkip:
		return `json:"-"`
	case ReasonSetByApp:
		return lang.pick("app tự đặt", "set by the app")
	case ReasonCredential:
		return lang.pick("thông tin đăng nhập hoặc bí mật", "credential or secret")
	case ReasonGrantsAccess:
		return lang.pick("cấp quyền", "grants access")
	case ReasonMoney:
		return lang.pick("tiền hoặc điểm của người dùng", "money or credit the user holds")
	case ReasonPersonal:
		return lang.pick("dữ liệu cá nhân", "personal data")
	}
	return ""
}

// Lang is the language of the commands' messages and of the comments in generated code.
type Lang string

const (
	Vi Lang = "vi"
	En Lang = "en"
)

func (l Lang) pick(vi, en string) string {
	if l == En {
		return en
	}
	return vi
}

// Words of a credential or secret: password, api_token, otp_secret, private_key, pin_hash.
var credential = []string{
	"password", "passwd", "pwd", "pass", "passphrase", "pin", "otp", "totp", "mfa", "token", "secret", "key",
	"salt", "hash", "hashed", "encrypted", "credential", "credentials", "recovery", "factor", "2fa", "nonce",
	"signature",
}

// Roots of a credential matched inside a word, for names written as one word: apikey, authtoken.
var credentialRoots = []string{"passw", "passcode", "token", "secret", "apikey", "privkey", "privatekey", "twofactor"}

// Words of what grants access (is_admin, role_id, email_verified_at, is_locked) and of who owns a record
// (owner_id), which a Query(user) often filters on.
var grants = []string{
	"owner", "owners", "admin", "administrator", "superuser", "super", "staff", "role", "roles", "permission",
	"permissions", "scope", "scopes", "ability", "abilities", "privilege", "privileges", "access", "verified",
	"locked", "banned", "blocked", "suspended", "disabled",
}

// Roots of what grants access matched inside a word: superadmin, isadmin.
var grantsRoots = []string{"admin", "superuser"}

// Words of money or credit the user holds: balance, credits_left, wallet_id, loyalty_points.
var money = []string{"balance", "credit", "credits", "wallet", "points", "salary", "payout", "payouts"}

// Words of personal data: ssn, national_id, passport_number, bank_account.
var personal = []string{"ssn", "national", "passport", "iban", "bank", "card", "cvv", "cvc", "cccd", "cmnd"}

// SensitiveReason is why the field named name (a Go field name or a column) stays out of generated code,
// or ReasonNone when it may go in. The name is split on `_` and before capitals (IsAdmin) and each word
// is compared, so encrypted_password, IsSuperuser and WalletBalance stay out too; a few roots also match
// inside one word (superadmin, APIKey). userModel is true for the model the panel signs in, where
// is_active decides who may sign in. The same lists as the Rust version (review L8).
func SensitiveReason(name string, jsonSkip, key, userModel bool) Reason {
	name = snake(name)
	if jsonSkip {
		return ReasonJSONSkip
	}
	if key || slices.Contains([]string{"id", "created_at", "updated_at", "deleted_at"}, name) {
		return ReasonSetByApp
	}
	words := strings.FieldsFunc(name, func(r rune) bool { return r == '_' })
	has := func(list []string) bool {
		return slices.ContainsFunc(words, func(w string) bool { return slices.Contains(list, w) })
	}
	hasRoot := func(roots []string) bool {
		return slices.ContainsFunc(words, func(w string) bool {
			return slices.ContainsFunc(roots, func(root string) bool { return strings.Contains(w, root) })
		})
	}
	switch {
	case has(credential) || hasRoot(credentialRoots):
		return ReasonCredential
	case has(grants) || hasRoot(grantsRoots) || (userModel && has([]string{"active", "inactive", "enabled"})):
		return ReasonGrantsAccess
	case has(money):
		return ReasonMoney
	case has(personal):
		return ReasonPersonal
	}
	return ReasonNone
}

// ForbiddenInGlobalSearch reports whether a column name is a credential, secret, or sensitive
// personal identifier that must never be indexed by panel-wide global search.
func ForbiddenInGlobalSearch(name string) Reason {
	switch r := SensitiveReason(name, false, false, false); r {
	case ReasonCredential, ReasonPersonal:
		return r
	default:
		return ReasonNone
	}
}

// snake is isAdmin → is_admin, CategoryID → category_id, APIKey → apikey; a snake-case name stays as it
// is, in lower case (the Rust version's rule).
func snake(name string) string {
	var b strings.Builder
	previousLower := false
	for _, c := range name {
		if c <= unicode.MaxASCII && unicode.IsUpper(c) && previousLower {
			b.WriteByte('_')
		}
		previousLower = c <= unicode.MaxASCII && (unicode.IsLower(c) || unicode.IsDigit(c))
		if c <= unicode.MaxASCII {
			c = unicode.ToLower(c)
		}
		b.WriteRune(c)
	}
	return b.String()
}
