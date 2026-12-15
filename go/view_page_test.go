package tinoleaf_test

import (
	"strings"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

// viewShop is shop whose products resource declares an infolist (and the view action), for the view page:
// GET _infolist/{resource}/{key} and _schema?page={resource}/{key}.
func viewShop(t *testing.T) (*laraveltest.Client, *laraveltest.Client) {
	t.Helper()
	products := productsResource()
	table := products.Table
	products.Table = func(p *Product) *tinoleaf.Table { return table(p).ViewAction() }
	products.Infolist = func(p *Product) *tinoleaf.Infolist {
		return tinoleaf.NewInfolist().
			Entry(tinoleaf.NewTextEntry(&p.Name).Label("Tên")).
			Entry(tinoleaf.NewTextEntry(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name })).
			Entry(tinoleaf.NewMoneyEntry(&p.Price).Label("Giá"))
	}
	c := newApp(t, shopPanel(true).Resource(products))
	ctx := c.Context()
	for _, name := range []string{"Bánh kem", "Bánh mì", "Kín"} {
		if err := model.Create(ctx, &Category{Name: name}); err != nil {
			t.Fatal(err)
		}
	}
	for _, p := range []Product{
		{Name: "Bánh kem dâu 20 cm", SKU: "BK-0142", CategoryID: 1, Price: 390000, Visible: true},
		{Name: "Giảm 50%_off", SKU: "KM-0001", CategoryID: 3, Price: 10000, Visible: true},
		{Name: "Ẩn đi", SKU: "AN-0001", CategoryID: 1, Price: 1},
	} {
		if err := model.Create(ctx, &p); err != nil {
			t.Fatal(err)
		}
	}
	admin := makeUser(t, c, "admin@example.vn", true, false)
	return c, c.ActingAs(admin)
}

func TestViewRecordHasOnlyTheDeclaredEntries(t *testing.T) {
	_, a := viewShop(t)
	res := a.Get("/admin/_infolist/products/1").AssertOK()
	assertSchema(t, "InfolistRecord", res.Body)
	for _, hidden := range []string{"BK-0142", "sku", "created_at"} {
		if strings.Contains(res.Body, hidden) {
			t.Errorf("%q is not an entry: %s", hidden, res.Body)
		}
	}
	if !strings.Contains(res.Body, `"Bánh kem"`) || !strings.Contains(res.Body, `"Bánh kem dâu 20 cm"`) {
		t.Errorf("name and related title expected: %s", res.Body)
	}
	// Category 3 is outside the category resource's Query: no title.
	res = a.Get("/admin/_infolist/products/2").AssertOK()
	if strings.Contains(res.Body, "Kín") {
		t.Errorf("title of a category outside its Query: %s", res.Body)
	}
}

func TestViewRecordIsGuardedLikeRecords(t *testing.T) {
	c, a := viewShop(t)
	c.Get("/admin/_infolist/products/1").AssertStatus(401)
	// Outside Query(user) (product 3) or no such key: 404.
	a.Get("/admin/_infolist/products/3").AssertStatus(404)
	a.Get("/admin/_infolist/products/999").AssertStatus(404)
	a.Get("/admin/_infolist/products/abc").AssertStatus(404)
	// A user who passes the panel gate but may not list or view products: 403, and no key is revealed.
	s := staff(t, c)
	s.Get("/admin/_infolist/products/1").AssertStatus(403)
	s.Get("/admin/_infolist/products/999").AssertStatus(403)
	s.Get("/admin/_schema?page=products/1").AssertStatus(403)
}

func TestNoInfolistNoViewPage(t *testing.T) {
	_, a := shop(t)
	a.Get("/admin/_infolist/products/1").AssertStatus(404)
	a.Get("/admin/_schema?page=products/1").AssertStatus(404)
}

func TestViewPageSchema(t *testing.T) {
	_, a := viewShop(t)
	res := a.Get("/admin/_schema?page=products/1").AssertOK()
	assertSchema(t, "Page", res.Body)
	for _, want := range []string{`"kind":"view"`, `"record_key":"1"`, `"infolist":`, `"title":"Bánh kem dâu 20 cm"`} {
		if !strings.Contains(res.Body, want) {
			t.Errorf("missing %s in %s", want, res.Body)
		}
	}
	a.Get("/admin/_schema?page=products/3").AssertStatus(404)
	// The list offers the view action: each row says whether the user may view it.
	rows := a.Get("/admin/_rows/products").AssertOK()
	if !strings.Contains(rows.Body, `"view":true`) {
		t.Errorf("rows without _can.view: %s", rows.Body)
	}
}
