package tinoleaf_test

import (
	"fmt"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestRecordsAndOptionsSeeFieldsInsideTabsAndFieldsets(t *testing.T) {
	products := productsResource()
	products.Form = func(p *Product) *tinoleaf.Form {
		return tinoleaf.NewForm().Tabs(
			tinoleaf.NewTab("thong-tin", "Thông tin & Giá").
				Icon(tinoschema.IconCube).
				Section(
					tinoleaf.NewSection("Chi tiết").
						Columns(3).
						Field(tinoleaf.NewTextInput(&p.Name).Label("Tên sản phẩm").ColumnSpan(2).Required()).
						Fieldset(
							tinoleaf.NewFieldset("Phân loại & Giá").
								Columns(2).
								Field(tinoleaf.NewSelect(&p.CategoryID).Relationship(func(c *Category) *string { return &c.Name }).Label("Danh mục").Required()).
								Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá").Required()),
						),
				),
			tinoleaf.NewTab("hien-thi", "Hiển thị").
				Icon(tinoschema.IconSliders).
				Section(
					tinoleaf.NewSection("Cửa hàng").
						Columns(2).
						Fieldset(
							tinoleaf.NewFieldset("Trạng thái").
								Columns(1).
								Field(tinoleaf.NewToggle(&p.Visible).Label("Hiện")),
						),
				),
		)
	}
	c := newApp(t, shopPanel(true).Resource(products))
	ctx := c.Context()
	var cats [3]int64
	for i, name := range []string{"Bánh kem", "Bánh mì", "Kín"} {
		cat := Category{Name: name}
		if err := model.Create(ctx, &cat); err != nil {
			t.Fatal(err)
		}
		cats[i] = cat.ID
	}
	var prods [2]int64
	for i, p := range []Product{
		{Name: "Bánh kem dâu 20 cm", SKU: "BK-0142", CategoryID: cats[0], Price: 390000, Visible: true},
		{Name: "Bánh mì bơ tỏi", SKU: "BM-0007", CategoryID: cats[1], Price: 35000, Visible: true},
	} {
		if err := model.Create(ctx, &p); err != nil {
			t.Fatal(err)
		}
		prods[i] = p.ID
	}
	catKey := func(i int) string { return strconv.FormatInt(cats[i], 10) }
	prodKey := func(i int) string { return strconv.FormatInt(prods[i], 10) }
	admin := makeUser(t, c, "admin@example.vn", true, false)
	a := c.ActingAs(admin)

	// _schema emits tabs and passes JSON Schema v1.3.
	pageRes := a.Get("/admin/_schema?page=products/create").AssertOK()
	assertSchema(t, "Page", pageRes.Body)
	if !strings.Contains(pageRes.Body, `"sections":[]`) || !strings.Contains(pageRes.Body, `"tabs":[`) {
		t.Fatalf("expected tabbed form schema, got %s", pageRes.Body)
	}

	// _options resolves relationship Select nested inside Tab -> Section -> Fieldset.
	optRes := a.Get("/admin/_options/products/category_id").AssertOK()
	assertSchema(t, "Options", optRes.Body)
	if !strings.Contains(optRes.Body, "Bánh kem") || strings.Contains(optRes.Body, "Kín") {
		t.Fatalf("unexpected options: %s", optRes.Body)
	}

	// GET _records reads every field from both tabs and resolves relationship label inside Fieldset.
	recRes := a.Get("/admin/_records/products/" + prodKey(0)).AssertOK()
	assertSchema(t, "Record", recRes.Body)
	sameJSON(t, []byte(recRes.Body), []byte(fmt.Sprintf(`{
		"key":%q,
		"data":{"name":"Bánh kem dâu 20 cm","category_id":%q,"price":390000,"visible":true},
		"labels":{"category_id":"Bánh kem"},
		"can":{"update":false,"delete":false}
	}`, prodKey(0), catKey(0))))

	// POST enforces relationship scope check on Select nested inside Tab -> Section -> Fieldset.
	denied := a.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh ngoài quyền",
		"category_id": catKey(2),
		"price":       100000,
	}).AssertStatus(422)
	assertSchema(t, "ValidationError", denied.Body)
	if !strings.Contains(denied.Body, `"category_id"`) {
		t.Fatalf("expected category_id scope error, got %s", denied.Body)
	}

	// POST and PATCH succeed for valid records across tabs and fieldsets.
	created := a.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh tab",
		"category_id": catKey(1),
		"price":       45000,
	}).AssertStatus(201)
	assertSchema(t, "Saved", created.Body)

	a.PatchJSON("/admin/_records/products/"+prodKey(1), map[string]any{
		"price": 42000,
	}).AssertOK()
	updated := a.Get("/admin/_records/products/" + prodKey(1)).AssertOK()
	if !strings.Contains(updated.Body, `"price":42000`) || !strings.Contains(updated.Body, `"visible":true`) {
		t.Fatalf("unexpected updated record: %s", updated.Body)
	}
}
