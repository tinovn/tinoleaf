package feature_test

// Shop integration tests covering all six Tinoleaf 0.2.1 / schema v1.7 features:
// 1. TextColumn.Limit(40) on warehouse preparing orders and pending-orders widget (rows keep full text).
// 2. DisabledWhen on Product.SalePrice when Product.OnSale == false.
// 3. NewJSONInput & NewJSONEntry on Product.Specs (create/read/update/422 invalid JSON/infolist).
// 4. TernaryFilter.Default(true) on /warehouse/stock and empty filter[is_visible]=.
// 5. TableWidget.Query on /admin/_widgets/don-cho-xac-nhan (only waiting orders).
// 6. Resource.HiddenInNavigation on Tags (hidden in sidebar, still accessible & gated).

import (
	"fmt"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	json "encoding/json/v2"

	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func TestProductDisabledWhenAndJSONSpecsWorkInShop(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	as := c.ActingAs(&boss)
	cakes := category(t, c, "Bánh kem", "banh-kem")

	// 1. Form schema exposes disabled_when on sale_price and json field on specs.
	formRes := as.GetJSON("/admin/_schema?page=products/create").AssertOK()
	assertSchema(t, "Page", formRes)
	if !strings.Contains(formRes.Body, `"disabled_when":{"field":"on_sale","op":"eq","value":false}`) {
		t.Fatalf("missing disabled_when on sale_price: %s", formRes.Body)
	}
	if !strings.Contains(formRes.Body, `"type":"json"`) || !strings.Contains(formRes.Body, `"name":"specs"`) {
		t.Fatalf("missing specs json field: %s", formRes.Body)
	}

	// 2. Invalid JSON specs returns 422; create with on_sale=false ignores submitted sale_price.
	bad := as.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh JSON lỗi",
		"sku":         "BK-V17-BAD",
		"price":       300_000,
		"category_id": cakes.ID,
		"specs":       "{broken",
	}).AssertStatus(422)
	assertSchema(t, "ValidationError", bad)
	if !strings.Contains(bad.Body, `"specs"`) {
		t.Fatalf("expected specs validation error: %s", bad.Body)
	}

	created := as.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh kem nhãn v17",
		"sku":         "BK-V17-01",
		"price":       390_000,
		"category_id": cakes.ID,
		"on_sale":     false,
		"sale_price":  250_000,
		"specs":       `{"khoi_luong_g":850,"bao_quan":"Ngăn mát"}`,
	}).AssertStatus(201)
	var saved struct {
		Key string `json:"key"`
	}
	if err := json.Unmarshal([]byte(created.Body), &saved); err != nil {
		t.Fatal(err)
	}

	prod, err := model.Query[models.Product]().WhereEq("sku", "BK-V17-01").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	if prod.OnSale || prod.SalePrice != nil {
		t.Fatalf("expected on_sale=false and sale_price=nil, got on_sale=%v sale_price=%v", prod.OnSale, prod.SalePrice)
	}
	if prod.Specs == nil {
		t.Fatal("expected specs to be stored")
	}

	// 3. Record and infolist return pretty-formatted 2-space indented JSON string.
	recRes := as.GetJSON("/admin/_records/products/" + saved.Key).AssertOK()
	assertSchema(t, "Record", recRes)
	var recBody struct {
		Data map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(recRes.Body), &recBody, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	formattedSpecs, ok := recBody.Data["specs"].(string)
	if !ok || !strings.Contains(formattedSpecs, "\n  \"") {
		t.Fatalf("expected 2-space indented specs JSON, got %q", formattedSpecs)
	}

	viewSchema := as.GetJSON("/admin/_schema?page=products/" + saved.Key).AssertOK()
	assertSchema(t, "Page", viewSchema)
	if !strings.Contains(viewSchema.Body, `"type":"json"`) {
		t.Fatalf("missing json entry in view page schema: %s", viewSchema.Body)
	}

	infolistRes := as.GetJSON("/admin/_infolist/products/" + saved.Key).AssertOK()
	assertSchema(t, "InfolistRecord", infolistRes)
	var infoBody struct {
		Data map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(infolistRes.Body), &infoBody, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if infoBody.Data["specs"] != formattedSpecs {
		t.Fatalf("infolist specs = %v, want %q", infoBody.Data["specs"], formattedSpecs)
	}

	// 4. Turning on_sale=true unlocks sale_price; turning off or keeping off preserves stored sale_price.
	as.PatchJSON("/admin/_records/products/"+saved.Key, map[string]any{
		"on_sale":    true,
		"sale_price": 340_000,
	}).AssertOK()
	unlocked, err := model.Find[models.Product](c.Context(), prod.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !unlocked.OnSale || unlocked.SalePrice == nil || *unlocked.SalePrice != 340_000 {
		t.Fatalf("expected on_sale=true sale_price=340000, got %+v", unlocked)
	}

	as.PatchJSON("/admin/_records/products/"+saved.Key, map[string]any{
		"on_sale":    false,
		"sale_price": 199_000,
	}).AssertOK()
	relocked, err := model.Find[models.Product](c.Context(), prod.ID)
	if err != nil {
		t.Fatal(err)
	}
	if relocked.OnSale || relocked.SalePrice == nil || *relocked.SalePrice != 340_000 {
		t.Fatalf("expected on_sale=false and preserved sale_price=340000, got %+v", relocked)
	}

	// Already off in DB: sending sale_price alone still preserves stored sale_price.
	as.PatchJSON("/admin/_records/products/"+saved.Key, map[string]any{
		"sale_price": 123_000,
	}).AssertOK()
	stillLocked, err := model.Find[models.Product](c.Context(), prod.ID)
	if err != nil {
		t.Fatal(err)
	}
	if stillLocked.SalePrice == nil || *stillLocked.SalePrice != 340_000 {
		t.Fatalf("expected preserved sale_price=340000 while already off, got %+v", stillLocked.SalePrice)
	}
}

func TestPendingOrdersWidgetLimitFilterDefaultAndHiddenTagsWork(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	asBoss := c.ActingAs(&boss)
	staff := kitchen(c)
	asStaff := c.ActingAs(&staff)
	user := shopper(c)
	asUser := c.ActingAs(&user)

	longNote := "Giao trước 17 giờ, gọi điện trước khi tới cổng chung cư toà B và viết chữ Chúc mừng sinh nhật."
	paidNote := "Đơn đã thanh toán"
	for _, ord := range []*models.Order{
		{Code: "DH-WAIT-1", ItemsCount: 2, Total: 420_000, Status: models.OrderStatusNew, Note: &longNote, PlacedAt: time.Now()},
		{Code: "DH-PAID-1", ItemsCount: 1, Total: 180_000, Status: models.OrderStatusPaid, Note: &paidNote, PlacedAt: time.Now()},
	} {
		if err := model.Create(c.Context(), ord); err != nil {
			t.Fatal(err)
		}
	}

	// 1. TableWidget.Query narrows don-cho-xac-nhan to waiting orders only and sends full note text.
	dashSchema := asBoss.GetJSON("/admin/_schema?page=").AssertOK()
	assertSchema(t, "Page", dashSchema)
	if !strings.Contains(dashSchema.Body, `"id":"don-cho-xac-nhan"`) || !strings.Contains(dashSchema.Body, `"limit":40`) {
		t.Fatalf("missing don-cho-xac-nhan widget or limit 40: %s", dashSchema.Body)
	}

	widgetRes := asBoss.GetJSON("/admin/_widgets/don-cho-xac-nhan").AssertOK()
	assertSchema(t, "TableWidgetData", widgetRes)
	var widgetBody struct {
		Data []map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(widgetRes.Body), &widgetBody, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if len(widgetBody.Data) != 1 || widgetBody.Data[0]["code"] != "DH-WAIT-1" || widgetBody.Data[0]["note"] != longNote {
		t.Fatalf("unexpected pending widget rows: %+v", widgetBody.Data)
	}

	// 2. Warehouse preparing orders declares limit: 40 and returns full note text.
	whOrdersSchema := asStaff.GetJSON("/warehouse/_schema?page=orders").AssertOK()
	assertSchema(t, "Page", whOrdersSchema)
	if !strings.Contains(whOrdersSchema.Body, `"limit":40`) {
		t.Fatalf("missing limit:40 on warehouse orders: %s", whOrdersSchema.Body)
	}
	whRows := asStaff.GetJSON("/warehouse/_rows/orders").AssertOK()
	if !strings.Contains(whRows.Body, longNote) {
		t.Fatalf("warehouse orders row truncated note: %s", whRows.Body)
	}

	// 3. Warehouse stock declares default: true on is_visible TernaryFilter; empty filter returns all rows.
	cakes := category(t, c, "Bánh kem", "banh-kem")
	for _, item := range []*models.Product{
		{CategoryID: cakes.ID, Name: "Bánh đang hiện", SKU: "WH-VIS-1", Price: 100_000, Stock: 5, IsVisible: true},
		{CategoryID: cakes.ID, Name: "Bánh đang ẩn", SKU: "WH-HID-1", Price: 100_000, Stock: 3, IsVisible: false},
	} {
		if err := model.Create(c.Context(), item); err != nil {
			t.Fatal(err)
		}
	}

	stockSchema := asStaff.GetJSON("/warehouse/_schema?page=stock").AssertOK()
	assertSchema(t, "Page", stockSchema)
	if !strings.Contains(stockSchema.Body, `"default":true`) {
		t.Fatalf("missing default:true on warehouse stock filter: %s", stockSchema.Body)
	}

	for _, tc := range []struct {
		query string
		want  int
	}{
		{"", 2},
		{"?filter[is_visible]=", 2},
		{"?filter[is_visible]=true", 1},
	} {
		res := asStaff.GetJSON("/warehouse/_rows/stock" + tc.query).AssertOK()
		var body struct {
			Total int `json:"total"`
		}
		if err := json.Unmarshal([]byte(res.Body), &body, json.RejectUnknownMembers(false)); err != nil {
			t.Fatal(err)
		}
		if body.Total != tc.want {
			t.Fatalf("stock%s total = %d, want %d", tc.query, body.Total, tc.want)
		}
	}

	// 4. Tags resource is hidden in navigation, yet /admin/_schema?page=tags still obeys permissions.
	var navPage struct {
		Navigation []struct {
			Items []struct {
				Page string `json:"page"`
			} `json:"items"`
		} `json:"navigation"`
	}
	if err := json.Unmarshal([]byte(dashSchema.Body), &navPage, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	for _, g := range navPage.Navigation {
		for _, item := range g.Items {
			if item.Page == "tags" {
				t.Fatalf("tags should be hidden from navigation: %s", dashSchema.Body)
			}
		}
	}
	tagsSchema := asBoss.GetJSON("/admin/_schema?page=tags").AssertOK()
	assertSchema(t, "Page", tagsSchema)
	asUser.GetJSON("/admin/_schema?page=tags").AssertForbidden()
}

func TestSeedersPopulateV17ProductAndOrderFields(t *testing.T) {
	c := tests.New(t)
	c.Seed("database")

	cake, err := model.Query[models.Product]().WhereEq("sku", "BK-0142").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	if !cake.OnSale || cake.SalePrice == nil || *cake.SalePrice != 370_000 {
		t.Fatalf("seeded BK-0142 promo = on_sale:%v sale_price:%v, want true/370000", cake.OnSale, cake.SalePrice)
	}
	if cake.Specs == nil {
		t.Fatalf("seeded BK-0142 specs is nil")
	}
	var specs map[string]any
	if err := json.Unmarshal(cake.Specs.V, &specs); err != nil {
		t.Fatalf("unmarshal seeded BK-0142 specs (%s): %v", string(cake.Specs.V), err)
	}
	if specs["duong_kinh_cm"] != float64(20) {
		t.Fatalf("seeded BK-0142 specs = %#v, want duong_kinh_cm=20", specs)
	}

	newest, err := model.Query[models.Order]().WhereEq("code", "10482").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	if newest.Note == nil || utf8.RuneCountInString(*newest.Note) <= 40 {
		t.Fatalf("seeded order 10482 note = %v, want > 40 chars", fmt.Sprint(newest.Note))
	}
}
