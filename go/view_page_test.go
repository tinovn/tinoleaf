package tinoleaf_test

import (
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

type viewFixture struct {
	c, a *laraveltest.Client
	prod [3]int64
}

func (f viewFixture) prodKey(i int) string { return strconv.FormatInt(f.prod[i], 10) }

// viewShop is shop whose products resource declares an infolist (and the view action), for the view page:
// GET _infolist/{resource}/{key} and _schema?page={resource}/{key}.
func viewShop(t *testing.T) viewFixture {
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
	var cats [3]int64
	for i, name := range []string{"Bánh kem", "Bánh mì", "Kín"} {
		cat := Category{Name: name}
		if err := model.Create(ctx, &cat); err != nil {
			t.Fatal(err)
		}
		cats[i] = cat.ID
	}
	var prods [3]int64
	for i, p := range []Product{
		{Name: "Bánh kem dâu 20 cm", SKU: "BK-0142", CategoryID: cats[0], Price: 390000, Visible: true},
		{Name: "Giảm 50%_off", SKU: "KM-0001", CategoryID: cats[2], Price: 10000, Visible: true},
		{Name: "Ẩn đi", SKU: "AN-0001", CategoryID: cats[0], Price: 1},
	} {
		if err := model.Create(ctx, &p); err != nil {
			t.Fatal(err)
		}
		prods[i] = p.ID
	}
	admin := makeUser(t, c, "admin@example.vn", true, false)
	return viewFixture{c: c, a: c.ActingAs(admin), prod: prods}
}

func TestViewRecordHasOnlyTheDeclaredEntries(t *testing.T) {
	f := viewShop(t)
	res := f.a.Get("/admin/_infolist/products/" + f.prodKey(0)).AssertOK()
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
	res = f.a.Get("/admin/_infolist/products/" + f.prodKey(1)).AssertOK()
	if strings.Contains(res.Body, "Kín") {
		t.Errorf("title of a category outside its Query: %s", res.Body)
	}
}

func TestViewRecordIsGuardedLikeRecords(t *testing.T) {
	f := viewShop(t)
	f.c.Get("/admin/_infolist/products/" + f.prodKey(0)).AssertStatus(401)
	// Outside Query(user) (product 3) or no such key: 404.
	f.a.Get("/admin/_infolist/products/" + f.prodKey(2)).AssertStatus(404)
	f.a.Get("/admin/_infolist/products/999999").AssertStatus(404)
	f.a.Get("/admin/_infolist/products/abc").AssertStatus(404)
	// A user who passes the panel gate but may not list or view products: 403, and no key is revealed.
	s := staff(t, f.c)
	s.Get("/admin/_infolist/products/" + f.prodKey(0)).AssertStatus(403)
	s.Get("/admin/_infolist/products/999999").AssertStatus(403)
	s.Get("/admin/_schema?page=products/" + f.prodKey(0)).AssertStatus(403)
}

func TestNoInfolistNoViewPage(t *testing.T) {
	s := shop(t)
	s.a.Get("/admin/_infolist/products/" + s.prodKey(0)).AssertStatus(404)
	s.a.Get("/admin/_schema?page=products/" + s.prodKey(0)).AssertStatus(404)
}

func TestViewPageSchema(t *testing.T) {
	f := viewShop(t)
	res := f.a.Get("/admin/_schema?page=products/" + f.prodKey(0)).AssertOK()
	assertSchema(t, "Page", res.Body)
	for _, want := range []string{`"kind":"view"`, `"record_key":"` + f.prodKey(0) + `"`, `"infolist":`, `"title":"Bánh kem dâu 20 cm"`} {
		if !strings.Contains(res.Body, want) {
			t.Errorf("missing %s in %s", want, res.Body)
		}
	}
	f.a.Get("/admin/_schema?page=products/" + f.prodKey(2)).AssertStatus(404)
	// The list offers the view action: each row says whether the user may view it.
	rows := f.a.Get("/admin/_rows/products").AssertOK()
	if !strings.Contains(rows.Body, `"view":true`) {
		t.Errorf("rows without _can.view: %s", rows.Body)
	}
}
