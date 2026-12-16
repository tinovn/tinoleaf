package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"strings"
	"testing"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/web"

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
	s := shopWith(t, latestProducts)
	dashboard := pageOf(t, s.a.Get("/admin/_schema").AssertOK().Body)
	nodes, _ := json.Marshal(dashboard.Widgets)
	sameJSON(t, nodes, []byte(`[
		{"type":"table","id":"san-pham-moi","title":"Sản phẩm mới","span":"main","resource":"products","columns":[
			{"type":"text","name":"name","label":"Tên"},{"type":"text","name":"category.name","label":"Danh mục"}]},
		{"type":"table","id":"chi-admin","resource":"products","columns":[{"type":"text","name":"name","label":"Name"}]}]`))

	res := s.a.Get("/admin/_widgets/san-pham-moi").AssertOK()
	assertSchema(t, "TableWidgetData", res.Body)
	// The two newest in Query ("Ẩn đi" is outside it); category 3 is hidden by its resource.
	sameJSON(t, []byte(res.Body), []byte(fmt.Sprintf(`{"data":[
		{"_key":%q,"_can":{"update":true,"delete":false},"name":"Giảm 50%%_off","category.name":null},
		{"_key":%q,"_can":{"update":false,"delete":true},"name":"BÁNH KEM ĐẶC BIỆT","category.name":"Bánh kem"}]}`, s.prodKey(3), s.prodKey(2))))
	s.a.Get("/admin/_widgets/khong-co").AssertNotFound()

	// Without the resource's CanViewAny, or the widget's CanView: 403 and not on the dashboard.
	st := staff(t, s.c)
	st.Get("/admin/_widgets/san-pham-moi").AssertForbidden()
	st.Get("/admin/_widgets/chi-admin").AssertForbidden()
	body := st.Get("/admin/_schema").AssertOK().Body
	if strings.Contains(body, `"widgets"`) {
		t.Errorf("staff sees widgets: %s", body)
	}
	s.c.Get("/admin/_widgets/san-pham-moi").AssertUnauthorized()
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

func numbers(products *tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User] {
	return []tinoleaf.Widget[User]{
		tinoleaf.NewStatsWidget[User]("so-lieu").
			Stat(tinoleaf.StatNumber("Sản phẩm", func(ctx tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				n, err := products.Query(ctx, ctx.User).Count(ctx)
				return tinoleaf.Value(n).Trend(12.14).Description(ctx.User.Email + " " + ctx.Timezone.String()), err
			})).
			Stat(tinoleaf.StatMoney("Doanh thu", func(tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				return tinoleaf.Value(390000).Badge("Cần xem", tinoschema.ColorWarning), nil
			})),
		tinoleaf.NewStatsWidget[User]("chia-cho-khong").
			Stat(tinoleaf.StatPercent("Tỉ lệ huỷ", func(tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				zero := 0.0
				return tinoleaf.Value(zero / zero), nil
			})),
		tinoleaf.NewStatsWidget[User]("loi-sql").
			Stat(tinoleaf.StatNumber("Lỗi", func(ctx tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				_, err := db.Table("no_such_table").Count(ctx)
				return tinoleaf.Value(0), err
			})),
		tinoleaf.NewStatsWidget[User]("tu-choi").
			Stat(tinoleaf.StatNumber("Từ chối", func(tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				return tinoleaf.Value(0), &web.Error{Status: 409, Message: "Đang khoá sổ."}
			})),
		tinoleaf.NewStatsWidget[User]("chi-admin-so").CanView(isAdmin).
			Stat(tinoleaf.StatNumber("Bí mật", func(tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				return tinoleaf.Value(1), nil
			})),
	}
}

func TestStatsWidget(t *testing.T) {
	s := shopWith(t, numbers)
	res := s.a.Get("/admin/_widgets/so-lieu").AssertOK()
	assertSchema(t, "StatsData", res.Body)
	sameJSON(t, []byte(res.Body), []byte(`{"stats":[
		{"label":"Sản phẩm","value":4,"format":"number","description":"admin@example.vn Asia/Ho_Chi_Minh","badge":{"label":"+12,1%","color":"success"}},
		{"label":"Doanh thu","value":390000,"format":"money","currency":"VND","badge":{"label":"Cần xem","color":"warning"}}]}`))

	// A failure is a plain 500: no SQL, no stat label; a 4xx from a closure is answered as it is.
	for _, id := range []string{"chia-cho-khong", "loi-sql"} {
		res := s.a.Get("/admin/_widgets/" + id).AssertStatus(500)
		sameJSON(t, []byte(res.Body), []byte(`{"message":"The widget could not be loaded."}`))
	}
	s.a.Get("/admin/_widgets/tu-choi").AssertStatus(409)

	// The staff user may use the panel: stats without CanView show; the one with CanView does not.
	st := staff(t, s.c)
	st.Get("/admin/_widgets/so-lieu").AssertOK()
	st.Get("/admin/_widgets/chi-admin-so").AssertForbidden()
	page := pageOf(t, st.Get("/admin/_schema").AssertOK().Body)
	var ids []string
	for _, w := range page.Widgets {
		node, _ := json.Marshal(w)
		var head struct {
			ID string `json:"id"`
		}
		_ = json.Unmarshal(node, &head, json.RejectUnknownMembers(false))
		ids = append(ids, head.ID)
	}
	if strings.Join(ids, ",") != "so-lieu,chia-cho-khong,loi-sql,tu-choi" {
		t.Errorf("staff dashboard widgets %v", ids)
	}
}

type camelInput struct {
	Name       string `json:"name"`
	CategoryID int64  `json:"categoryId"`
}

type untaggedInput struct {
	Name       string `json:"name"`
	CategoryID int64
}

// The relationship's value is checked against the category resource under `category_id`: an input that takes
// the same model field under another key would skip that check, so the app does not start.
func TestARelationshipInputUnderAnotherNameStopsTheApp(t *testing.T) {
	create := func(ctx context.Context, _ *User, in camelInput) (*Product, error) { return nil, nil }
	r := productsResource()
	r.Create = tinoleaf.CreateWith(create)
	err := panelError(t, shopPanel(true).Resource(r))
	if err == nil || !strings.Contains(err.Error(), "takes CategoryID as `categoryId`") || !strings.Contains(err.Error(), `json:"category_id"`) {
		t.Fatalf("camelCase input: %v", err)
	}
	update := func(ctx context.Context, _ *User, _ *Product, in untaggedInput) error { return nil }
	r = productsResource()
	r.Update = tinoleaf.UpdateWith(update)
	if err := panelError(t, shopPanel(true).Resource(r)); err == nil || !strings.Contains(err.Error(), "takes CategoryID as `CategoryID`") {
		t.Fatalf("untagged input: %v", err)
	}
}
