package feature_test

import (
	"fmt"
	"net/url"
	"reflect"
	"testing"

	json "encoding/json/v2"

	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

// Who reaches the panel: a guest gets 401, a shopper 403 (and the same 422 as a wrong password when
// signing in), an admin gets in. Every answer carries the security headers.

// reads is every GET endpoint of the panel, for the catalog.
var reads = []string{
	"/admin/_me",
	"/admin/_schema?page=",
	"/admin/_widgets/so-lieu",
	"/admin/_widgets/revenue-chart",
	"/admin/_widgets/don-moi",
	"/admin/_widgets/don-cho-xac-nhan",
	"/admin/_schema?page=products",
	"/admin/_rows/products",
	"/admin/_rows/categories",
	"/admin/_options/products/category_id",
}

func TestAGuestGets401Everywhere(t *testing.T) {
	c := tests.New(t)
	cakes := category(t, c, "Bánh kem", "banh-kem")
	cake := product(t, c, cakes, "Bánh kem dâu", "BK-0001", 390_000, 10)
	for _, path := range append(reads, fmt.Sprintf("/admin/_records/products/%d", cake.ID)) {
		res := c.GetJSON(path).AssertUnauthorized()
		assertSchema(t, "Error", res)
		assertSecurityHeaders(t, res)
	}
	res := c.PostJSON("/admin/_records/products", map[string]any{"name": "Mới", "sku": "BK-0002", "price": 1000, "category_id": cakes.ID})
	res.AssertUnauthorized()
	assertSecurityHeaders(t, res)
}

func TestAShopperGets403Everywhere(t *testing.T) {
	c := tests.New(t)
	user := shopper(c)
	cakes := category(t, c, "Bánh kem", "banh-kem")
	cake := product(t, c, cakes, "Bánh kem dâu", "BK-0001", 390_000, 10)
	record := fmt.Sprintf("/admin/_records/products/%d", cake.ID)
	as := c.ActingAs(&user)
	for _, path := range append(reads, record) {
		res := as.GetJSON(path).AssertForbidden()
		assertSchema(t, "Error", res)
		assertSecurityHeaders(t, res)
	}
	// Permission comes before validation: an empty body gets 403, not 422.
	as.PostJSON("/admin/_records/products", map[string]any{}).AssertForbidden()
	as.PatchJSON(record, map[string]any{"price": 1}).AssertForbidden()
	as.DeleteJSON(record).AssertForbidden()
	as.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{fmt.Sprint(cake.ID)}}).AssertForbidden()
	c.AssertDatabaseHas("products", map[string]any{"id": cake.ID, "price": 390_000})
}

func TestSigningInRefusesAShopperLikeAWrongPassword(t *testing.T) {
	c := tests.New(t)
	user := shopper(c)
	boss := admin(c)
	refused := c.PostJSON("/admin/_login", map[string]any{"email": user.Email, "password": "password"}).AssertStatus(422)
	assertSchema(t, "ValidationError", refused)
	c.GetJSON("/admin/_me").AssertUnauthorized()
	wrong := c.PostJSON("/admin/_login", map[string]any{"email": boss.Email, "password": "not the password"}).AssertStatus(422)
	var a, b any
	if json.Unmarshal([]byte(refused.Body), &a) != nil || json.Unmarshal([]byte(wrong.Body), &b) != nil || !reflect.DeepEqual(a, b) {
		t.Errorf("a shopper's refusal %s differs from a wrong password's %s", refused.Body, wrong.Body)
	}

	signedIn := c.PostJSON("/admin/_login", map[string]any{"email": boss.Email, "password": "password"}).AssertNoContent()
	assertSecurityHeaders(t, signedIn)
	c.GetJSON("/admin/_me").AssertOK()
}

func TestAnAdminReadsEveryEndpoint(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	cakes := category(t, c, "Bánh kem", "banh-kem")
	cake := product(t, c, cakes, "Bánh kem dâu", "BK-0001", 390_000, 10)
	as := c.ActingAs(&boss)
	for _, tc := range []struct{ path, def string }{
		{"/admin/_me", "Me"},
		{"/admin/_schema?page=", "Page"},
		{"/admin/_schema?page=products", "Page"},
		{"/admin/_schema?page=categories", "Page"},
		{"/admin/_rows/products", "Rows"},
		{"/admin/_rows/categories", "Rows"},
		{"/admin/_options/products/category_id", "Options"},
		{"/admin/_schema?page=orders", "Page"},
		{"/admin/_schema?page=customers", "Page"},
		{"/admin/_rows/orders", "Rows"},
		{"/admin/_rows/customers", "Rows"},
		{"/admin/_options/orders/customer_id", "Options"},
		{"/admin/_widgets/so-lieu", "StatsData"},
		{"/admin/_widgets/revenue-chart", "ChartWidgetData"},
		{"/admin/_widgets/don-moi", "TableWidgetData"},
		{"/admin/_widgets/don-cho-xac-nhan", "TableWidgetData"},
		{fmt.Sprintf("/admin/_records/products/%d", cake.ID), "Record"},
	} {
		res := as.GetJSON(tc.path)
		if res.Status != 200 {
			t.Errorf("%s: %d %s", tc.path, res.Status, res.Body)
			continue
		}
		assertSchema(t, tc.def, res)
		assertSecurityHeaders(t, res)
	}
}

// Searching ignores accents both ways, through the sqlitefold function bootstrap/app.go imports.
func TestTheProductSearchIgnoresAccents(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	cakes := category(t, c, "Bánh kem", "banh-kem")
	product(t, c, cakes, "Bánh kem dâu", "BK-0001", 390_000, 10)
	product(t, c, cakes, "Bông lan trứng muối", "BL-0001", 120_000, 10)
	as := c.ActingAs(&boss)
	for query, want := range map[string]int{"banh kem dau": 1, "BÁNH": 2, "BÁNH KEM DÂU": 1, "trung muoi": 1, "dâu": 1, "bo": 1, "xyz": 0} {
		var rows struct {
			Data []map[string]any `json:"data"`
		}
		res := as.GetJSON("/admin/_rows/products?q=" + url.QueryEscape(query)).AssertOK()
		if err := json.Unmarshal([]byte(res.Body), &rows, json.RejectUnknownMembers(false)); err != nil {
			t.Fatal(err)
		}
		if len(rows.Data) != want {
			t.Errorf("search %q: %d rows, want %d", query, len(rows.Data), want)
		}
	}
}

func TestTheStarterPagesStillWork(t *testing.T) {
	// Tinoleaf leaves the app alone: the Inertia welcome page and the API answer as before.
	c := tests.New(t)
	c.Get("/").AssertOK()
	c.Get("/api/version").AssertOK()
}
