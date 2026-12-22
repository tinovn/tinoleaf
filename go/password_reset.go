package tinoleaf

import (
	"context"
	"strings"
	"unicode"

	"go.laravel.com/auth"
)

// "Forgot password?" on the login page: a one-time link by email that sets a new password
// (schema/v1/http-contract.md §4). Off unless a panel sets Panel.PasswordReset.

const (
	// defaultResetTTLMinutes is how long a link works when TTLMinutes is not set.
	defaultResetTTLMinutes = 60
	// defaultResetMinLength is the fewest characters of a new password when neither MinPasswordLength nor
	// the panel's Profile sets it: the profile's own default.
	defaultResetMinLength = 12
)

// PasswordReset says how a panel's "Forgot password?" works. Set it with Panel.PasswordReset:
//
//	tinoleaf.NewPanel[models.User]("admin").PasswordReset(tinoleaf.NewPasswordReset[models.User]().TTLMinutes(60))
//
// The link is built from APP_URL (or BaseURL), never from the request's Host. The default email is plain
// text in the panel's language, sent in the background through the app's default mailer; SendUsing
// replaces it. Users are found by their email column, as auth.ModelUsers does.
type PasswordReset[U auth.Authenticatable] struct {
	ttlMinutes        int
	minPasswordLength int
	baseURL           string
	sendUsing         func(ctx context.Context, user *U, resetURL string) error
}

// NewPasswordReset gives links that work for 60 minutes, and asks new passwords as long as the profile
// page does (12 characters without a profile).
func NewPasswordReset[U auth.Authenticatable]() *PasswordReset[U] {
	return &PasswordReset[U]{ttlMinutes: defaultResetTTLMinutes}
}

// TTLMinutes sets how many minutes a link works, 15 to 120 (checked at boot). Default 60.
func (c *PasswordReset[U]) TTLMinutes(minutes int) *PasswordReset[U] {
	c.ttlMinutes = minutes
	return c
}

// MinPasswordLength sets the fewest characters of the new password, 8 to 128 and at least the profile
// page's PasswordMinLength (checked at boot). Default: the profile's, or 12.
func (c *PasswordReset[U]) MinPasswordLength(length int) *PasswordReset[U] {
	c.minPasswordLength = length
	return c
}

// BaseURL sets the origin the link starts with, such as https://shop.example.com, instead of APP_URL.
// Absolute http(s) without query or fragment (checked at boot).
func (c *PasswordReset[U]) BaseURL(url string) *PasswordReset[U] {
	c.baseURL = url
	return c
}

// SendUsing sends the link yourself, such as through a queued mailable. send gets the user and the
// absolute link; an error is reported, the token is dropped, and the answer stays the same 200. Keep it
// quick (queue the work): a slow send makes an existing account answer later than an unknown one.
func (c *PasswordReset[U]) SendUsing(send func(ctx context.Context, user *U, resetURL string) error) *PasswordReset[U] {
	c.sendUsing = send
	return c
}

// minLength is the length the reset form asks for: this setting, else the profile's, else 12.
func (c *PasswordReset[U]) minLength(profile *Profile) int {
	switch {
	case c.minPasswordLength != 0:
		return c.minPasswordLength
	case profile != nil:
		return profile.passwordMinLength
	default:
		return defaultResetMinLength
	}
}

// validBaseURL: https://shop.example.com or http://127.0.0.1:8000/sub, absolute http(s) with a host, no
// query or fragment, no whitespace or "\".
func validBaseURL(url string) bool {
	rest, ok := strings.CutPrefix(url, "https://")
	if !ok {
		rest, ok = strings.CutPrefix(url, "http://")
	}
	if !ok {
		return false
	}
	host, _, _ := strings.Cut(rest, "/")
	if host == "" || strings.Contains(host, "@") || strings.ContainsAny(url, "?#\\") {
		return false
	}
	return !strings.ContainsFunc(url, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) })
}
