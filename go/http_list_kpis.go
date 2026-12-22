package tinoleaf

import (
	"go.laravel.com/auth"
	"go.laravel.com/web"
)

// listKPIsOf answers GET {path}/_list-kpis/{resource} (schema/v1 1.20).
//
// Security check order:
// 401 (unauthenticated) -> 403 (!panel.access) -> 404 (unknown resource or no ListKPIs declared)
// -> 403 (!resource.CanViewAny) -> 200 ListKPIsData (with per-tile or batch errors isolated to error: true).
func (p *Panel[U]) listKPIsOf(r *web.Request) *web.Response {
	user := auth.User[U](r)
	res := p.findResource(r.PathValue("resource"))
	if res == nil || !res.hasListKPIs() {
		return web.Fail(errNotFound)
	}
	if ok, err := res.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	return res.listKPIsData(r, p, user)
}
