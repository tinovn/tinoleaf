package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"strings"
	"testing"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/laraveltest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func latestProducts(products *tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User] {
	return []tinoleaf.Widget[User]{
		tinoleaf.NewTableWidget("san-pham-moi", products, 2, func(p *Product) []tinoleaf.Column {
			return []tinoleaf.Column{
				tinoleaf.NewTextColumn(&p.Name).Label("Tên"),
				tinoleaf.NewTextColumn(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name }),
			}
		}).Title("Sản phẩm mới").Span(tinoschema.WidgetSpanMain),
		tinoleaf.NewTableWidget("chi-admin", products, 1, func(p *Product) []tinoleaf.Column {
			return []tinoleaf.Column{tinoleaf.NewTextColumn(&p.Name)}
		}).CanView(func(_ context.Context, u *User) error { return auth.Allow(u.Email == "admin@example.vn") }),
	}
}

func TestTableWidget(t *testing.T) {
	c, a := shopWith(t, latestProducts)
	dashboard := pageOf(t, a.Get("/admin/_schema").AssertOK().Body)
	nodes, _ := json.Marshal(dashboard.Widgets)
	sameJSON(t, nodes, []byte(`[
		{"type":"table","id":"san-pham-moi","title":"Sản phẩm mới","span":"main","resource":"products","columns":[
			{"type":"text","name":"name","label":"Tên"},{"type":"text","name":"category.name","label":"Danh mục"}]},
		{"type":"table","id":"chi-admin","resource":"products","columns":[{"type":"text","name":"name","label":"Name"}]}]`))

	res := a.Get("/admin/_widgets/san-pham-moi").AssertOK()
	assertSchema(t, "TableWidgetData", res.Body)
	// The two newest in Query ("Ẩn đi", key 5, is outside it); category 3 is hidden by its resource.
	sameJSON(t, []byte(res.Body), []byte(`{"data":[
		{"_key":"4","_can":{"update":true,"delete":false},"name":"Giảm 50%_off","category.name":null},
		{"_key":"3","_can":{"update":false,"delete":true},"name":"BÁNH KEM ĐẶC BIỆT","category.name":"Bánh kem"}]}`))
	a.Get("/admin/_widgets/khong-co").AssertNotFound()

	// Without the resource's CanViewAny, or the widget's CanView: 403 and not on the dashboard.
	s := staff(t, c)
	s.Get("/admin/_widgets/san-pham-moi").AssertForbidden()
	s.Get("/admin/_widgets/chi-admin").AssertForbidden()
	body := s.Get("/admin/_schema").AssertOK().Body
	if strings.Contains(body, `"widgets"`) {
		t.Errorf("staff sees widgets: %s", body)
	}
	c.Get("/admin/_widgets/san-pham-moi").AssertUnauthorized()
}

func TestWidgetMistakesStopTheApp(t *testing.T) {
	cols := func(p *Product) []tinoleaf.Column { return []tinoleaf.Column{tinoleaf.NewTextColumn(&p.Name)} }
	for name, tc := range map[string]struct {
		widgets func(products *tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User]
		want    string
	}{
		"bad id": {func(r *tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User] {
			return []tinoleaf.Widget[User]{tinoleaf.NewTableWidget("Mới", r, 5, cols)}
		}, "widget id `Mới`"},
		"same id": {func(r *tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User] {
			return []tinoleaf.Widget[User]{tinoleaf.NewTableWidget("moi", r, 5, cols), tinoleaf.NewTableWidget("moi", r, 5, cols)}
		}, "two widgets use the id `moi`"},
		"limit": {func(r *tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User] {
			return []tinoleaf.Widget[User]{tinoleaf.NewTableWidget("moi", r, 101, cols)}
		}, "the limit is 1 to 100"},
		"resource not in the panel": {func(*tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User] {
			return []tinoleaf.Widget[User]{tinoleaf.NewTableWidget("moi", productsResource(), 5, cols)}
		}, "the panel has no resource `products`"},
		"no column": {func(r *tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User] {
			return []tinoleaf.Widget[User]{tinoleaf.NewTableWidget("moi", r, 5, func(*Product) []tinoleaf.Column { return nil })}
		}, "has no column"},
	} {
		t.Run(name, func(t *testing.T) {
			products := productsResource()
			panel := shopPanel(true).Resource(products)
			for _, w := range tc.widgets(products) {
				panel.Widget(w)
			}
			err := panelError(t, panel)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Errorf("got %v, want %q", err, tc.want)
			}
		})
	}
}

// panelError is the error laravel.New returns for an app with panel.
func panelError(t *testing.T, panel *tinoleaf.Panel[User]) error {
	t.Helper()
	_, err := laravel.New(laravel.Options{
		Config:   laraveltest.Config(),
		Env:      config.NewEnv(nil),
		Packages: []laravel.Package{tinoleaf.New(panel)},
	})
	return err
}
