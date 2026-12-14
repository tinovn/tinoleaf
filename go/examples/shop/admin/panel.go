// Package admin is the Shop's admin panel: Tinoleaf draws it from these declarations. Add a resource with
// make:tinoleaf-resource.
package admin

import (
	tinoleaf "github.com/tinovn/tinoleaf/go"

	"github.com/tinovn/tinoleaf/go/examples/shop/admin/resources"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/policies"
)

// docs:start panel

// Panel is the admin panel at /admin.
func Panel() *tinoleaf.Panel[models.User] {
	return tinoleaf.NewPanel[models.User]("admin").
		Path("/admin").
		Brand("Shop").
		Locale(tinoleaf.Vi).
		Access(policies.ViewPanel).
		LoginGuard(policies.LoginGuard).
		NavigationGroup("Bán hàng").
		Resource(resources.Orders()).
		Resource(resources.Customers()).
		NavigationGroup("Hàng hoá").
		Resource(resources.Products()).
		Resource(resources.Categories())
}

// docs:end
