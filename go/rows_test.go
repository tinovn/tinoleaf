package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/internal/foldsql"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"
)

type Product struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	SKU        string    `json:"sku"`
	CategoryID int64     `json:"category_id"`
	Price      int64     `json:"price"`
	Visible    bool      `json:"visible"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

type productInput struct {
	Name       string `json:"name"`
	CategoryID int64  `json:"category_id"`
	Price      int64  `json:"price"`
}

func (f *productInput) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Name, rule.Required), rule.Field(&f.CategoryID, rule.Required))
}

type productPatch struct {
	Name       validation.Sometimes[string] `json:"name"`
	CategoryID validation.Sometimes[int64]  `json:"category_id"`
	Price      validation.Sometimes[int64]  `json:"price"`
}

func (f *productPatch) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Name, rule.Required))
}

func productsResource() *tinoleaf.Resource[Product, User] {
	return &tinoleaf.Resource[Product, User]{
		Slug: "products", Icon: tinoschema.IconCube, Label: "sản phẩm", PluralLabel: "Sản phẩm",
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên").Searchable().Sortable().Description(&p.SKU)).
				Column(tinoleaf.NewTextColumn(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name })).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").Sortable()).
				Column(tinoleaf.NewToggleColumn(&p.Visible).Label("Hiện")).
				Filter(tinoleaf.NewSelectFilter(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name })).
				Filter(tinoleaf.NewTernaryFilter(&p.Visible).Label("Hiện")).
				EditAction()
		},
		Form: func(p *Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
				Field(tinoleaf.NewSelect(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name })).
				Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá"))
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in productInput) (*Product, error) {
			p := Product{Name: in.Name, SKU: "MOI", CategoryID: in.CategoryID, Price: in.Price, Visible: true}
			return &p, model.Create(ctx, &p)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, p *Product, in productPatch) error {
			if v, ok := in.Name.Get(); ok {
				p.Name = v
			}
			if v, ok := in.CategoryID.Get(); ok {
				p.CategoryID = v
			}
			if v, ok := in.Price.Get(); ok {
				p.Price = v
			}
			return model.Save(ctx, p)
		}),
		// "Ẩn đi" is outside every user's scope.
		Query: func(context.Context, *User) *model.Builder[Product] {
			return model.Query[Product]().Where("name", "<>", "Ẩn đi")
		},
		CanViewAny: isAdmin, CanCreate: isAdmin,
		CanView: func(*Product) auth.Ability[User] { return isAdmin },
		CanUpdate: func(p *Product) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(p.Price < 100000 && u.Email != staffEmail) }
		},
		CanDelete: func(p *Product) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(!p.Visible && u.Email != staffEmail) }
		},
	}
}

type shopFixture struct {
	c, a *laraveltest.Client
	cat  [3]int64 // Bánh kem, Bánh mì, Kín
	prod [5]int64 // Bánh kem dâu 20 cm, Bánh mì bơ tỏi, BÁNH KEM ĐẶC BIỆT, Giảm 50%_off, Ẩn đi
}

func (s shopFixture) catKey(i int) string  { return strconv.FormatInt(s.cat[i], 10) }
func (s shopFixture) prodKey(i int) string { return strconv.FormatInt(s.prod[i], 10) }

// shop seeds three categories (the third outside the category resource's Query) and products.
func shop(t *testing.T) shopFixture {
	t.Helper()
	return shopWith(t, nil)
}

// shopWith is shop with dashboard widgets built on the products resource of the panel.
func shopWith(t *testing.T, widgets func(products *tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User]) shopFixture {
	t.Helper()
	products := productsResource()
	panel := shopPanel(true).Resource(products)
	if widgets != nil {
		for _, w := range widgets(products) {
			panel.Widget(w)
		}
	}
	c := newApp(t, panel)
	ctx := c.Context()
	var cats [3]int64
	for i, name := range []string{"Bánh kem", "Bánh mì", "Kín"} {
		cat := Category{Name: name}
		if err := model.Create(ctx, &cat); err != nil {
			t.Fatal(err)
		}
		cats[i] = cat.ID
	}
	var prods [5]int64
	for i, p := range []Product{
		{Name: "Bánh kem dâu 20 cm", SKU: "BK-0142", CategoryID: cats[0], Price: 390000, Visible: true},
		{Name: "Bánh mì bơ tỏi", SKU: "BM-0007", CategoryID: cats[1], Price: 35000, Visible: true},
		{Name: "BÁNH KEM ĐẶC BIỆT", SKU: "BK-0200", CategoryID: cats[0], Price: 520000},
		{Name: "Giảm 50%_off", SKU: "KM-0001", CategoryID: cats[2], Price: 10000, Visible: true},
		{Name: "Ẩn đi", SKU: "AN-0001", CategoryID: cats[0], Price: 1},
	} {
		if err := model.Create(ctx, &p); err != nil {
			t.Fatal(err)
		}
		prods[i] = p.ID
	}
	admin := makeUser(t, c, "admin@example.vn", true, false)
	return shopFixture{c: c, a: c.ActingAs(admin), cat: cats, prod: prods}
}

type rowsPage struct {
	Total   int              `json:"total"`
	PerPage int              `json:"per_page"`
	Data    []tinoschema.Row `json:"data"`
}

func rowsOf(t *testing.T, a *laraveltest.Client, query string) rowsPage {
	t.Helper()
	res := a.Get("/admin/_rows/products?" + query).AssertOK()
	assertSchema(t, "Rows", res.Body)
	var page rowsPage
	if err := json.Unmarshal([]byte(res.Body), &page, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	return page
}

func names(page rowsPage) string {
	var out []string
	for _, row := range page.Data {
		out = append(out, string(row.Values["name"].Raw()))
	}
	return strings.Join(out, ",")
}

func TestRowsProjectTheDeclaredColumns(t *testing.T) {
	s := shop(t)
	res := s.a.Get("/admin/_rows/products").AssertOK()
	var keys map[string]any
	if err := json.Unmarshal([]byte(res.Body), &keys); err != nil {
		t.Fatal(err)
	}
	if len(keys) != 13 {
		t.Errorf("paginator keys %v", keys)
	}
	page := rowsOf(t, s.a, "")
	if page.Total != 4 || page.PerPage != 25 {
		t.Errorf("total %d per page %d", page.Total, page.PerPage)
	}
	// Newest key first; product 4 is in category 3, which the category resource does not show.
	row, _ := json.Marshal(page.Data[0])
	sameJSON(t, row, []byte(fmt.Sprintf(`{"_key":%q,"_can":{"update":true,"delete":false},"name":"Giảm 50%%_off","sku":"KM-0001","category.name":null,"price":10000,"visible":true}`, s.prodKey(3))))
	row, _ = json.Marshal(page.Data[3])
	sameJSON(t, row, []byte(fmt.Sprintf(`{"_key":%q,"_can":{"update":false,"delete":false},"name":"Bánh kem dâu 20 cm","sku":"BK-0142","category.name":"Bánh kem","price":390000,"visible":true}`, s.prodKey(0))))
}

func TestSearchIgnoresMarksAndCase(t *testing.T) {
	s := shop(t)
	nfd := "Ba\u0301nh mi\u0300 que" // stored decomposed
	if err := model.Create(s.c.Context(), &Product{Name: nfd, SKU: "BM-0300", CategoryID: s.cat[1], Price: 5000}); err != nil {
		t.Fatal(err)
	}
	for _, registered := range []bool{true, false} { // tinoleaf_fold, then nested replace()
		foldsql.Registered.Store(registered)
		if got := names(rowsOf(t, s.a, "q="+url.QueryEscape("banh kem"))); got != `"BÁNH KEM ĐẶC BIỆT","Bánh kem dâu 20 cm"` {
			t.Errorf("registered=%v: %s", registered, got)
		}
		if got := names(rowsOf(t, s.a, "q="+url.QueryEscape("bánh MÌ"))); got != `"`+nfd+`","Bánh mì bơ tỏi"` {
			t.Errorf("registered=%v: NFD: %s", registered, got)
		}
		if got := names(rowsOf(t, s.a, "q="+url.QueryEscape("DAC biet"))); got != `"BÁNH KEM ĐẶC BIỆT"` {
			t.Errorf("registered=%v: %s", registered, got)
		}
		if got := names(rowsOf(t, s.a, "q="+url.QueryEscape("50%_"))); got != `"Giảm 50%_off"` {
			t.Errorf("registered=%v: %%: %s", registered, got)
		}
		if got := names(rowsOf(t, s.a, "q="+url.QueryEscape("0%"))); got != `"Giảm 50%_off"` {
			t.Errorf("registered=%v: %%: %s", registered, got)
		}
		if got := rowsOf(t, s.a, "q="+url.QueryEscape("ẩn đi")).Total; got != 0 {
			t.Errorf("a record outside Query was found")
		}
	}
	foldsql.Registered.Store(true)
	res := s.a.Get("/admin/_rows/products?q=" + strings.Repeat("a", 101)).AssertStatus(422)
	assertSchema(t, "ValidationError", res.Body)
}

func TestRowsSortFilterAndPage(t *testing.T) {
	s := shop(t)
	if got := names(rowsOf(t, s.a, "sort=price&dir=desc")); got != `"BÁNH KEM ĐẶC BIỆT","Bánh kem dâu 20 cm","Bánh mì bơ tỏi","Giảm 50%_off"` {
		t.Errorf("sort: %s", got)
	}
	if got := names(rowsOf(t, s.a, "filter[category_id]="+s.catKey(0)+"&sort=name")); got != `"BÁNH KEM ĐẶC BIỆT","Bánh kem dâu 20 cm"` {
		t.Errorf("filter: %s", got)
	}
	if got := rowsOf(t, s.a, "filter[visible]=false").Total; got != 1 {
		t.Errorf("ternary filter: %d", got)
	}
	if got := rowsOf(t, s.a, "filter[visible]=").Total; got != 4 {
		t.Errorf("empty filter: %d", got)
	}
	if got := rowsOf(t, s.a, "per_page=10").PerPage; got != 10 {
		t.Errorf("per_page %d", got)
	}
	if got := rowsOf(t, s.a, "per_page=7").PerPage; got != 25 {
		t.Errorf("per_page 7 → %d", got)
	}
	for query, field := range map[string]string{
		"sort=sku":               "sort",
		"sort=category.name":     "sort",
		"sort=visible":           "sort",
		"dir=up":                 "dir",
		"filter[nope]=1":         "filter.nope",
		"filter[category_id]=a1": "filter.category_id",
		"filter[visible]=1":      "filter.visible",
	} {
		res := s.a.Get("/admin/_rows/products?" + query).AssertStatus(422)
		assertSchema(t, "ValidationError", res.Body)
		if !strings.Contains(res.Body, `"`+field+`"`) {
			t.Errorf("%s: %s", query, res.Body)
		}
	}
}

func TestRowsNeedViewAny(t *testing.T) {
	s := shop(t)
	staff(t, s.c).Get("/admin/_rows/products").AssertForbidden()
	s.a.Get("/admin/_rows/secrets").AssertForbidden()
	s.a.Get("/admin/_rows/nothing").AssertNotFound()
	s.c.Get("/admin/_rows/products").AssertUnauthorized()
}

// staff signs in an admin who passes the panel gate but has no permission on the test resources.
func staff(t *testing.T, c *laraveltest.Client) *laraveltest.Client {
	t.Helper()
	return c.ActingAs(makeUser(t, c, staffEmail, true, false))
}
