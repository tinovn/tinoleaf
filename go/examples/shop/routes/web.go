package routes

import (
	"net/http"

	"go.laravel.com/config"
	"go.laravel.com/inertia"
	"go.laravel.com/routing"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/examples/shop/handlers/welcome"
	"github.com/tinovn/tinoleaf/go/examples/shop/handlers/workingstore"
)

func Web(route *routing.Router, cfg *config.Config) {
	route.Get("/", welcome.Show)
	route.Without(inertia.Middleware{}).JSON().Group(func(api *routing.Router) {
		api.Get("/shop/working-store", workingstore.Show)
		api.Put("/shop/working-store", workingstore.Update)
	})

	route.Fallback(func(*web.Request) *web.Response {
		return web.Abort(http.StatusNotFound)
	})
}
