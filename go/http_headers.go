package tinoleaf

import (
	"strings"

	"go.laravel.com/web"
)

// contentSecurityPolicy is the policy of every panel response (schema/v1/http-contract.md §7).
const contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self'; " +
	"style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
	"frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"

// securityHeaders sets the panel's security headers on every response under its path. It is prepended to
// the web group (so the CSRF 403 the group gives has them) and to the global stack (so a 405, answered
// before any group, has them too).
type securityHeaders struct {
	path string
}

func (h securityHeaders) Handle(r *web.Request, next web.Next) *web.Response {
	inside := isUnder(r.URL.Path, h.path)
	res := next(r)
	if !inside || res == nil {
		return res
	}
	// A file the panel sends keeps its own sandbox policy.
	if !strings.Contains(res.Header.Get("Content-Security-Policy"), "sandbox") {
		res.Header.Set("Content-Security-Policy", contentSecurityPolicy)
	}
	res.Header.Set("X-Frame-Options", "DENY")
	res.Header.Set("X-Content-Type-Options", "nosniff")
	res.Header.Set("Referrer-Policy", "same-origin")
	res.Header.Set("Cache-Control", "no-store")
	return res
}

// isUnder reports whether path is prefix or below it: /admin and /admin/_me, not /administrator.
func isUnder(path, prefix string) bool {
	rest, ok := strings.CutPrefix(path, prefix)
	return ok && (rest == "" || rest[0] == '/')
}
