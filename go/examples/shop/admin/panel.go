// Package admin is the Shop's admin panel: Tinoleaf draws it from these declarations. Add a resource with
// make:tinoleaf-resource.
package admin

import (
	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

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
		Appearance(tinoleaf.NewAppearance().UserChoice()).
		Locale(tinoleaf.Vi).
		StaffArea().
		CompactTopbar().
		LoginHero(
			tinoleaf.NewLoginHero("/login-hero.svg").
				Label("Không gian cửa hàng").
				Title("Quản lý đơn hàng và hàng hoá tại một nơi.").
				Text("Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng."),
		).
		ContextPicker(tinoleaf.NewContextPicker("Cửa hàng làm việc", "/shop/working-store")).
		UserRoles(func(u *models.User) string { return resources.RoleLabel(u.Role) }).
		DatabaseNotifications().
		TablePreferences().
		SavedViews(
			tinoleaf.NewSavedViews[models.User]().
				CanShare(policies.IsAdmin),
		).
		GlobalSearchPlaceholder("Tìm đơn hàng, sản phẩm, khách hàng").
		Access(policies.ViewPanel).
		LoginGuard(policies.LoginGuard).
		NavigationGroup("Bán hàng").
		Resource(orders).
		Resource(customers).
		CustomPage(ShiftOpsPage(orders, products)).
		NavigationGroup("Hàng hoá").
		Resource(products).
		Resource(resources.Tags()).
		// docs:start admin-cluster
		Cluster("cai-dat", "Cài đặt", schema.IconGear).
		ClusterSection("Hàng hoá").
		Resource(resources.Categories()).
		ClusterSection("Cửa hàng").
		Resource(resources.Staff()).
		// docs:end
		// docs:start dashboard-period
		DashboardPeriod(
			tinoleaf.StandardDashboardPeriod().
				Default(schema.PeriodPreset30d).
				AllowCustom().
				AllowCompare().
				DefaultCompare().
				MaxDays(366),
		).
		// docs:end
		Widget(Numbers(orders, customers, products)).
		Widget(RevenueChart(orders)).
		Widget(OrdersByStatus(orders)).
		Widget(LatestOrders(orders)).
		Widget(PendingOrders(orders))
}

// docs:end

// Profile is the profile page: change the password, two-step sign-in with an app, signed-in sessions. Not on
// a public demo, whose visitors share accounts: one changing the password or turning on a code would lock
// out the next.
// docs:start shop-profile
func Profile() *tinoleaf.Profile {
	return tinoleaf.NewProfile().TwoFactor("Shop").Sessions()
}

// docs:end

// PasswordReset is "Forgot password?" on the login page: a reset link by email, built from APP_URL. While
// testing, MAIL_MAILER=log writes the email to the log instead of sending it. Not on a public demo, as the
// profile page.
// docs:start shop-password-reset
func PasswordReset() *tinoleaf.PasswordReset[models.User] {
	return tinoleaf.NewPasswordReset[models.User]().TTLMinutes(60)
}

// docs:end
