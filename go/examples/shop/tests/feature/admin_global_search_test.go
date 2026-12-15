package feature_test

// The topbar search finds orders by code, products by name or SKU and customers by name or email, and each
// hit opens the record's page.

import (
	json "encoding/json/v2"
	"strconv"
	"testing"
	"time"

	"go.laravel.com/model"

	tinoschema "github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func TestTheTopbarSearchOpensOrdersProductsAndCustomers(t *testing.T) {
	client := tests.New(t)
	as := client.ActingAs(new(admin(client)))
	ctx := client.Context()
	ngan := models.Customer{Name: "Nguyễn Kim Ngân", Email: "ngan@example.vn", Tier: "regular"}
	if err := model.Create(ctx, &ngan); err != nil {
		t.Fatal(err)
	}
	order := models.Order{Code: "DH-24017", CustomerID: &ngan.ID, ItemsCount: 1, Total: 390_000, Status: models.OrderStatusPaid, PlacedAt: time.Now()}
	if err := model.Create(ctx, &order); err != nil {
		t.Fatal(err)
	}
	strawberry := product(t, client, category(t, client, "Bánh kem", "banh-kem"), "Bánh kem dâu", "BK-0142", 390_000, 10)
	id := func(n int64) string { return strconv.FormatInt(n, 10) }

	search := func(q string) []tinoschema.GlobalSearchHit {
		t.Helper()
		res := as.Get("/admin/_search?q=" + q).AssertOK()
		assertSchema(t, "GlobalSearchResponse", res)
		var body tinoschema.GlobalSearchResponse
		if err := json.Unmarshal([]byte(res.Body), &body); err != nil {
			t.Fatal(err)
		}
		return body.Hits
	}

	want := tinoschema.GlobalSearchHit{
		Resource: "orders", ResourceLabel: "Đơn hàng", Icon: tinoschema.IconClipboard, Key: id(order.ID),
		Title: "DH-24017", Subtitle: "Đã thanh toán", Href: "/admin/orders/" + id(order.ID),
	}
	if hits := search("dh-24017"); len(hits) != 1 || hits[0] != want {
		t.Errorf("order hits %+v", hits)
	}
	// Products declare an infolist view page: a hit opens the view page.
	if hits := search("bk-0142"); len(hits) != 1 || hits[0].Href != "/admin/products/"+id(strawberry.ID) {
		t.Errorf("product hits %+v", hits)
	}
	if hits := search("kim%20ngan"); len(hits) != 1 || hits[0].Href != "/admin/customers/"+id(ngan.ID) || hits[0].Subtitle != "ngan@example.vn" {
		t.Errorf("customer hits %+v", hits)
	}
}

func TestTheBarShowsOnEveryPageOfThePanelOnly(t *testing.T) {
	client := tests.New(t)
	page := client.ActingAs(new(admin(client))).Get("/admin/_schema?page=orders").AssertOK()
	var body tinoschema.Page
	if err := json.Unmarshal([]byte(page.Body), &body); err != nil {
		t.Fatal(err)
	}
	if body.GlobalSearch == nil || body.GlobalSearch.Placeholder != "Tìm đơn hàng, sản phẩm, khách hàng" {
		t.Errorf("global_search %+v", body.GlobalSearch)
	}
	client.ActingAs(new(shopper(client))).Get("/admin/_search?q=a").AssertForbidden()
}
