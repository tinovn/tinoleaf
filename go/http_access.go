package tinoleaf

import (
	"context"
	"errors"

	"go.laravel.com/auth"
	"go.laravel.com/web"
)

// panelAccess lets a request through only for a signed-in user that Access allows and LoginGuard passes:
// 401 for a guest, 403 otherwise. A locked account is refused on every request of a session it already
// had, and of a remember cookie.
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
	return next(r)
}

// allows reports whether user may use the panel: Access allows it and LoginGuard passes. An error other
// than a denial (a failing query in the policy) is returned.
func (p *Panel[U]) allows(ctx context.Context, user *U) (bool, error) {
	err := auth.AuthorizeFor(ctx, user, p.access)
	var denial *auth.Denial
	if errors.As(err, &denial) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return p.loginGuard == nil || p.loginGuard(user), nil
}
