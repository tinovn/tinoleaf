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
	orders, customers, products := resources.Orders(), resources.Customers(), resources.Products()
	return tinoleaf.NewPanel[models.User]("admin").
		Path("/admin").
		Brand("Shop").
		Locale(tinoleaf.Vi).
		DatabaseNotifications().
		GlobalSearchPlaceholder("Tìm đơn hàng, sản phẩm, khách hàng").
		Access(policies.ViewPanel).
		LoginGuard(policies.LoginGuard).
		NavigationGroup("Bán hàng").
		Resource(orders).
		Resource(customers).
		NavigationGroup("Hàng hoá").
		Resource(products).
		Resource(resources.Categories()).
		Resource(resources.Tags()).
		Widget(Numbers(orders, customers, products)).
		Widget(RevenueChart(orders)).
		Widget(LatestOrders(orders))
}

// docs:end
