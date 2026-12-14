package bootstrap

import (
	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/inertia"
	"go.laravel.com/web"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"

	"github.com/tinovn/tinoleaf/go/examples/shop/admin"
	"github.com/tinovn/tinoleaf/go/examples/shop/commands"
	"github.com/tinovn/tinoleaf/go/examples/shop/database/migrations"
	"github.com/tinovn/tinoleaf/go/examples/shop/database/schema"
	"github.com/tinovn/tinoleaf/go/examples/shop/database/seeders"
	"github.com/tinovn/tinoleaf/go/examples/shop/jobs"
	"github.com/tinovn/tinoleaf/go/examples/shop/listeners"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/resources"
	"github.com/tinovn/tinoleaf/go/examples/shop/routes"
	"github.com/tinovn/tinoleaf/go/examples/shop/services"
)

func Options() laravel.Options {
	opts := laravel.Options{
		Routes: laravel.Routes{
			Web:      routes.Web,
			API:      routes.API,
			Channels: routes.Channels,
			Health:   "/up",
		},
		Middleware: func(m *laravel.Middleware, cfg *config.Config) {
			m.Proxies = []string{"127.0.0.1"}

			m.Web.Append(auth.Session[models.User]{})

			m.Web.Append(inertia.Middleware{
				Share:     share,
				ErrorPage: "Error",
			})
		},
		Views: resources.Views,

		Drivers:    []db.Driver{sqlite.Driver},
		Migrations: migrations.All,
		Schema:     schema.Dumps,
		Seeders:    seeders.All,

		Commands:  commands.All,
		Schedule:  commands.Schedule,
		Listeners: listeners.All,
		Jobs:      jobs.All,

		Services: laravel.BuildServices(services.New),

		// docs:start provider-registration
		Packages: []laravel.Package{tinoleaf.New(admin.Panel())},
		// docs:end
	}
	// Apply ADMIN_PATH and ASSET_PREFIX from env (including laraveltest.Env) without modifying
	// the docs:start panel or provider-registration snippets extracted by site/.
	panel := admin.Panel()
	opts.Configure = func(_ *config.Config, env *config.Env) {
		if path := env.String("ADMIN_PATH", ""); path != "" {
			panel.Path(path)
		}
		if prefix := env.String("ASSET_PREFIX", ""); prefix != "" {
			panel.AssetPrefix(prefix)
		}
	}
	opts.Packages = []laravel.Package{tinoleaf.New(panel)}
	return opts
}

func share(r *web.Request) (inertia.Props, error) {
	return inertia.Props{
		"name":   config.From(r).App.Name,
		"status": r.Session().Get("status"),
	}, nil
}
