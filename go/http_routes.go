package tinoleaf

import (
	"fmt"
	"log/slog"

	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/inertia"
	"go.laravel.com/routing"
)

// register checks the panel and installs its middleware and routes. Every call starts from the
// declarations again, so the framework may call it more than once.
func (p *Panel[U]) register(app *laravel.Registrar) error {
	resources, err := p.check()
	if err != nil {
		return err
	}
	// Sign-in counters live in the cache: a store that keeps nothing would let every attempt through.
	switch store := app.Config().Cache.Store; store {
	case "discard":
		return fmt.Errorf("Tinoleaf panel `%s`: the cache store is `discard`, which keeps no sign-in counter. Set CACHE_STORE to database or redis.", p.id)
	case "memory":
		slog.Warn("tinoleaf: the cache store is memory; sign-in counters are lost on restart and not shared between servers. Use database or redis in production.", "panel", p.id)
	}
	p.runtime = resources

	app.Middleware(func(m *laravel.Middleware) {
		m.Global.Prepend(securityHeaders{path: p.path})
		m.Web.Prepend(securityHeaders{path: p.path})
	})
	app.Web(func(route *routing.Router, _ *config.Config) {
		name := "tinoleaf." + p.id + "."
		route.Prefix(p.path).Without(inertia.Middleware{}).Group(func(panel *routing.Router) {
			panel.JSON().Group(func(api *routing.Router) {
				api.Post("/_login", p.login).Name(name + "sign-in")
				api.Post("/_logout", p.logout).Name(name + "sign-out")
				api.Middleware(panelAccess[U]{panel: p}).Group(func(api *routing.Router) {
					api.Get("/_me", p.me).Name(name + "me")
					api.Get("/_schema", p.schemaPage).Name(name + "schema")
				})
			})
			panel.Get("", p.shell).Name(name + "home")
			panel.Get("/{rest...}", p.shell).Name(name + "page")
		})
	})
	return nil
}
