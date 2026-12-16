package feature_test

// Shop integration tests covering Tinoleaf 0.2.4 / schema v1.10 features:
// 1. Warehouse panel ChromeColor("#134e4a") alongside BrandColor("#0f766e") in Boot and Page.
// 2. Product header link action "view-category" ("Xem danh mục") -> {base}/categories/{category_id}/edit.
// 3. Orders table row link action "view-customer" ("Xem khách hàng", new_tab) -> {base}/customers/{customer_id}
//    (hidden for walk-in orders without a customer; POST _action returns 404).
// 4. Customer "orders" relation hidden on edit page and editable on view page (.HiddenOnEdit().AllowOnView()).
// 5. Product "tags" relation empty state with dynamic EmptyAction "Xem danh sách nhãn" -> {base}/tags.

import (
	json "encoding/json/v2"
	"fmt"
	"html"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

var shopBootAttr = regexp.MustCompile(`<div id="tinoleaf" data-boot="([^"]*)"></div>`)

func TestShopV110WarehouseChromeColor(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	as := c.ActingAs(&boss)

	// Warehouse HTML shell Boot carries both color and chrome_color.
	whShell := c.Get("/warehouse").AssertOK()
	match := shopBootAttr.FindStringSubmatch(whShell.Body)
	if len(match) != 2 {
		t.Fatalf("warehouse shell missing data-boot:\n%s", whShell.Body)
	}
	whBootRaw := html.UnescapeString(match[1])
	var whBoot tinoschema.Boot
	if err := json.Unmarshal([]byte(whBootRaw), &whBoot); err != nil {
		t.Fatal(err)
	}
	if whBoot.Panel.Brand.Color != "#0f766e" || whBoot.Panel.Brand.ChromeColor != "#134e4a" {
		t.Fatalf("warehouse boot brand = %+v, want color=#0f766e chrome_color=#134e4a", whBoot.Panel.Brand)
	}

	whPageRes := as.GetJSON("/warehouse/_schema?page=").AssertOK()
	assertSchema(t, "Page", whPageRes)
	var whPage tinoschema.Page
	if err := json.Unmarshal([]byte(whPageRes.Body), &whPage); err != nil {
		t.Fatal(err)
	}
	if whPage.Panel.Brand.Color != "#0f766e" || whPage.Panel.Brand.ChromeColor != "#134e4a" {
		t.Fatalf("warehouse page brand = %+v, want color=#0f766e chrome_color=#134e4a", whPage.Panel.Brand)
	}

	// Admin panel keeps default chrome (no chrome_color emitted).
	adminPage := as.GetJSON("/admin/_schema?page=").AssertOK()
	assertSchema(t, "Page", adminPage)
	if strings.Contains(adminPage.Body, `"chrome_color"`) {
		t.Fatalf("admin panel should omit chrome_color:\n%s", adminPage.Body)
	}
}

func TestShopV110LinkActionsRelationsAndEmptyAction(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk("local"))
	c.Seed("database")
	boss := admin(c)
	as := c.ActingAs(&boss)

	// 1. Product header link action "view-category" on edit and view pages + tags relation empty_state.action.
	//    BN-0007 (Croissant bơ) has no seeded tags.
	croissant, err := model.Query[models.Product]().WhereEq("sku", "BN-0007").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	croissantKey := strconv.FormatInt(croissant.ID, 10)
	wantCatURL := fmt.Sprintf("/admin/categories/%d/edit", croissant.CategoryID)

	for _, suffix := range []string{"/edit", ""} {
		res := as.GetJSON("/admin/_schema?page=products/" + croissantKey + suffix).AssertOK()
		assertSchema(t, "Page", res)
		var page tinoschema.Page
		if err := json.Unmarshal([]byte(res.Body), &page); err != nil {
			t.Fatal(err)
		}
		var viewCat *tinoschema.CustomAction
		for i := range page.Actions {
			if page.Actions[i].Name == "view-category" {
				viewCat = &page.Actions[i]
			}
		}
		if viewCat == nil || !viewCat.Link || viewCat.NewTab || viewCat.Icon != tinoschema.IconTag || viewCat.Label != "Xem danh mục" || viewCat.URL != wantCatURL {
			t.Fatalf("products%s view-category action = %+v, want url=%q", suffix, viewCat, wantCatURL)
		}
		if len(page.Relations) != 1 || page.Relations[0].Name != "tags" {
			t.Fatalf("products%s relations = %+v", suffix, page.Relations)
		}
		es := page.Relations[0].Table.EmptyState
		if es == nil || es.Title != "Sản phẩm chưa có nhãn" ||
			es.Description != "Gắn nhãn để lọc sản phẩm nhanh hơn." ||
			es.Action == nil || es.Action.Label != "Xem danh sách nhãn" || es.Action.URL != "/admin/tags" {
			t.Fatalf("products%s tags empty_state = %+v", suffix, es)
		}
	}
	// Croissant really has 0 tags so the empty state triggers in the UI.
	tagRows := as.GetJSON("/admin/_relations/products/" + croissantKey + "/tags/_rows").AssertOK()
	assertSchema(t, "Rows", tagRows)
	if keys := relationKeys(t, tagRows.Body); len(keys) != 0 {
		t.Fatalf("BN-0007 expected 0 tags, got %v", keys)
	}
	// POST _action for link action returns 404.
	as.PostJSON("/admin/_action/products/view-category", map[string]any{"key": croissantKey}).AssertStatus(404)

	// 2. Orders table row link action "view-customer" (new_tab) — present for customer orders, absent for guest orders.
	ordersSchema := as.GetJSON("/admin/_schema?page=orders").AssertOK()
	assertSchema(t, "Page", ordersSchema)
	var ordersPage tinoschema.Page
	if err := json.Unmarshal([]byte(ordersSchema.Body), &ordersPage); err != nil {
		t.Fatal(err)
	}
	var viewCust *tinoschema.CustomAction
	for _, ra := range ordersPage.Table.Actions {
		if ra.Type == tinoschema.RowActionCustom && ra.Custom != nil && ra.Custom.Name == "view-customer" {
			viewCust = ra.Custom
		}
	}
	if viewCust == nil || !viewCust.Link || !viewCust.NewTab || viewCust.Icon != tinoschema.IconUser || viewCust.Label != "Xem khách hàng" || viewCust.URL != "" {
		t.Fatalf("orders table view-customer action = %+v", viewCust)
	}

	ordersRowsRes := as.GetJSON("/admin/_rows/orders?per_page=50").AssertOK()
	assertSchema(t, "Rows", ordersRowsRes)
	var orderRows tinoschema.Rows
	if err := json.Unmarshal([]byte(ordersRowsRes.Body), &orderRows); err != nil {
		t.Fatal(err)
	}
	var sawWithCustomer, sawGuest bool
	for _, row := range orderRows.Data {
		if row.Values["customer.name"].IsNull() {
			sawGuest = true
			if row.Can.Actions["view-customer"] {
				t.Fatalf("guest order %s should have _can.actions[view-customer]=false", row.Key)
			}
			if _, has := row.ActionURLs["view-customer"]; has {
				t.Fatalf("guest order %s should omit _action_urls[view-customer]", row.Key)
			}
		} else {
			sawWithCustomer = true
			if !row.Can.Actions["view-customer"] {
				t.Fatalf("customer order %s should have _can.actions[view-customer]=true", row.Key)
			}
			gotURL := row.ActionURLs["view-customer"]
			if !strings.HasPrefix(gotURL, "/admin/customers/") {
				t.Fatalf("customer order %s _action_urls[view-customer] = %q", row.Key, gotURL)
			}
		}
	}
	if !sawWithCustomer || !sawGuest {
		t.Fatalf("expected both customer and guest orders in first 50 rows (with=%v guest=%v)", sawWithCustomer, sawGuest)
	}
	as.PostJSON("/admin/_action/orders/view-customer", map[string]any{"key": orderRows.Data[0].Key}).AssertStatus(404)

	// 3. Customer "orders" relation hidden on edit page, shown with can.create=true on view page.
	cust, err := model.Query[models.Customer]().OrderBy("id").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	custKey := strconv.FormatInt(cust.ID, 10)
	custEdit := as.GetJSON("/admin/_schema?page=customers/" + custKey + "/edit").AssertOK()
	assertSchema(t, "Page", custEdit)
	if strings.Contains(custEdit.Body, `"relations"`) {
		t.Fatalf("customer edit page should hide orders relation:\n%s", custEdit.Body)
	}
	custView := as.GetJSON("/admin/_schema?page=customers/" + custKey).AssertOK()
	assertSchema(t, "Page", custView)
	custView.AssertJSONPath("relations.0.name", "orders").AssertJSONPath("relations.0.can.create", true)
}

func TestShopV110SubpathAdminPathPrefix(t *testing.T) {
	t.Setenv("ADMIN_PATH", "/go/admin")
	c := tests.New(t, laraveltest.Env(map[string]string{"ADMIN_PATH": "/go/admin"}))
	boss := admin(c)
	as := c.ActingAs(&boss)

	cakes := category(t, c, "Bánh kem", "banh-kem")
	cake := product(t, c, cakes, "Bánh dâu", "BK-9901", 350_000, 5)
	cust := models.Customer{Name: "Lan Nguyễn", Email: "lan-subpath@example.vn", Tier: "vip"}
	if err := model.Create(c.Context(), &cust); err != nil {
		t.Fatal(err)
	}
	ord := models.Order{Code: "99001", CustomerID: &cust.ID, ItemsCount: 1, Total: 350_000, Status: models.OrderStatusNew, PlacedAt: time.Now()}
	if err := model.Create(c.Context(), &ord); err != nil {
		t.Fatal(err)
	}

	prodEdit := as.GetJSON("/go/admin/_schema?page=products/" + strconv.FormatInt(cake.ID, 10) + "/edit").AssertOK()
	assertSchema(t, "Page", prodEdit)
	if !strings.Contains(prodEdit.Body, fmt.Sprintf(`"url":"/go/admin/categories/%d/edit"`, cakes.ID)) {
		t.Fatalf("product view-category missing /go/admin prefix:\n%s", prodEdit.Body)
	}
	if !strings.Contains(prodEdit.Body, `"url":"/go/admin/tags"`) {
		t.Fatalf("product tags empty action missing /go/admin prefix:\n%s", prodEdit.Body)
	}

	orderRows := as.GetJSON("/go/admin/_rows/orders").AssertOK()
	assertSchema(t, "Rows", orderRows)
	if !strings.Contains(orderRows.Body, fmt.Sprintf(`"view-customer":"/go/admin/customers/%d"`, cust.ID)) {
		t.Fatalf("orders _action_urls missing /go/admin prefix:\n%s", orderRows.Body)
	}
}
