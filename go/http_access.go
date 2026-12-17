package tinoleaf

import (
	"context"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/web"
)

// panelAccess lets a request through only for a signed-in user that Access allows and LoginGuard passes:
// 401 for a guest, 403 otherwise. A locked account is refused on every request of a session it already
// had, and of a remember cookie. The rest of the request carries its RequestContext.
type panelAccess[U auth.Authenticatable] struct {
	panel *Panel[U]
}

func (a panelAccess[U]) Handle(r *web.Request, next web.Next) *web.Response {
	user := auth.User[U](r)
	if user == nil {
		return web.Fail(auth.ErrUnauthenticated)
	}
	allowed, err := a.panel.allows(r, user)
	if err != nil {
		return web.Fail(err)
	}
	if !allowed {
		return web.Abortf(403, "%s", textNoPanelAccess.in(a.panel.locale))
	}
	roles := ""
	if a.panel.userRoles != nil {
		roles = strings.TrimSpace(a.panel.userRoles(user))
	}
	return next(withRequestScope(r, &requestScope{
		request: RequestContext{
			PanelID:   a.panel.id,
			UserID:    (*user).AuthIdentifier(),
			UserRoles: roles,
			IP:        r.IP(),
			Port:      sourcePort(r),
			RequestID: r.ID(),
		},
		cipher: a.panel.totpCipher,
	}))
}

// allows reports whether user may use the panel: Access allows it and LoginGuard passes. An error other
// than a denial (a failing query in the policy) is returned.
func (p *Panel[U]) allows(ctx context.Context, user *U) (bool, error) {
	ok, err := allowed(ctx, user, p.access)
	if err != nil || !ok {
		return false, err
	}
	return p.loginGuard == nil || p.loginGuard(user), nil
}
