package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"maps"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/auth"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/webtest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

// POST _action/{resource}/{action} for custom actions: the check order (404 unknown action, 403
// CanViewAny, 404 record outside Query(user), 403 CanRun before any 422), the reason and dialog fields,
// one transaction per run, _can.actions on rows and _options?action= for dialog fields.

const ownerEmail = "admin@example.vn"

type moveInput struct {
	CategoryID int64 `json:"category_id"`
}

func (f *moveInput) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.CategoryID, rule.Required))
}

// onlyOwner lets the shop owner run an action; other admins may list products but not run it.
func onlyOwner(_ context.Context, u *User) error { return auth.Allow(u.Email == ownerEmail) }

type actionFixture struct {
	c, owner, other *laraveltest.Client
	cat             [3]int64
	prod            [5]int64
}

func (f actionFixture) catKey(i int) string  { return strconv.FormatInt(f.cat[i], 10) }
func (f actionFixture) prodKey(i int) string { return strconv.FormatInt(f.prod[i], 10) }

func actionShop(t *testing.T) actionFixture {
	t.Helper()
	publish := tinoleaf.NewAction[Product, User]("publish", "Đăng bán").
		CanRun(func(p *Product) auth.Ability[User] {
			return func(ctx context.Context, u *User) error {
				if err := onlyOwner(ctx, u); err != nil {
					return err
				}
				return auth.Allow(!p.Visible)
			}
		}).
		Handle(func(ctx tinoleaf.ActionContext[User], p *Product) (tinoleaf.ActionOutcome, error) {
			p.Visible = true
			return tinoleaf.ActionSuccess("Đã đăng " + p.Name), model.Save(ctx, p)
		})
	move := tinoleaf.NewActionWithInput[moveInput, Product, User]("move", "Đổi danh mục").
		ConfirmReason("Đổi danh mục", "Ghi rõ lý do.", 10).
		Field(tinoleaf.NewInputSelect("category_id", "Danh mục mới").Relationship(func(c *Category) *string { return &c.Name }).Required()).
		CanRun(func(*Product) auth.Ability[User] { return onlyOwner }).
		Handle(func(ctx tinoleaf.ActionContext[User], p *Product, in moveInput) (tinoleaf.ActionOutcome, error) {
			p.CategoryID = in.CategoryID
			return tinoleaf.ActionSuccess("Đã chuyển: " + ctx.Reason), model.Save(ctx, p)
		})
	// Renaming to "Ẩn đi" takes the product out of every user's Query.
	hide := tinoleaf.NewAction[Product, User]("hide", "Giấu").
		CanRun(func(*Product) auth.Ability[User] { return onlyOwner }).
		Handle(func(ctx tinoleaf.ActionContext[User], p *Product) (tinoleaf.ActionOutcome, error) {
			p.Name = "Ẩn đi"
			return tinoleaf.ActionSuccess("Đã giấu"), model.Save(ctx, p)
		})
	showAll := tinoleaf.NewBulkAction[Product, User]("show-all", "Hiện trên cửa hàng").
		CanRun(func(p *Product) auth.Ability[User] {
			return func(ctx context.Context, u *User) error {
				if err := onlyOwner(ctx, u); err != nil {
					return err
				}
				return auth.Allow(!p.Visible)
			}
		}).
		Handle(func(ctx tinoleaf.ActionContext[User], products []*Product) (tinoleaf.ActionOutcome, error) {
			for _, p := range products {
				if strings.HasPrefix(p.SKU, "LOCKED") {
					return tinoleaf.ActionOutcome{}, errors.New("locked")
				}
				p.Visible = true
				if err := model.Save(ctx, p); err != nil {
					return tinoleaf.ActionOutcome{}, err
				}
			}
			return tinoleaf.ActionSuccess("Đã hiện sản phẩm"), nil
		})
	recount := tinoleaf.NewHeaderAction[User]("recount", "Đếm lại kho").
		CanRun(onlyOwner).
		Handle(func(tinoleaf.ActionContext[User]) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionInfo("Đã đếm lại kho"), nil
		})

	products := productsResource()
	table := products.Table
	products.Table = func(p *Product) *tinoleaf.Table {
		return table(p).Action(publish).Action(move).Action(hide).BulkAction(showAll).HeaderAction(recount)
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
	var prods [5]int64
	for i, p := range []Product{
		{Name: "A nháp", SKU: "A-1", CategoryID: cats[0], Price: 1000},
		{Name: "B đang bán", SKU: "B-1", CategoryID: cats[0], Price: 1000, Visible: true},
		{Name: "C nháp", SKU: "C-1", CategoryID: cats[0], Price: 1000},
		{Name: "D khoá", SKU: "LOCKED-1", CategoryID: cats[0], Price: 1000},
		{Name: "Ẩn đi", SKU: "AN-1", CategoryID: cats[0], Price: 1000},
	} {
		if err := model.Create(ctx, &p); err != nil {
			t.Fatal(err)
		}
		prods[i] = p.ID
	}
	owner := makeUser(t, c, ownerEmail, true, false)
	other := makeUser(t, c, "second@example.vn", true, false)
	return actionFixture{c: c, owner: c.ActingAs(owner), other: c.ActingAs(other), cat: cats, prod: prods}
}

func productByID(t *testing.T, c *laraveltest.Client, id int64) Product {
	t.Helper()
	p, err := model.Query[Product]().Find(c.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

func TestCustomActionCheckOrder(t *testing.T) {
	f := actionShop(t)
	f.c.PostJSON("/admin/_action/products/publish", map[string]any{"key": f.prodKey(0)}).AssertStatus(401)
	f.owner.PostJSON("/admin/_action/products/nope", map[string]any{"key": f.prodKey(0)}).AssertStatus(404)
	staff(t, f.c).PostJSON("/admin/_action/products/publish", map[string]any{"key": f.prodKey(0)}).AssertStatus(403)
	// Outside Query(user), unknown or missing key: 404.
	f.owner.PostJSON("/admin/_action/products/publish", map[string]any{"key": f.prodKey(4)}).AssertStatus(404)
	f.owner.PostJSON("/admin/_action/products/publish", map[string]any{"key": "abc"}).AssertStatus(404)
	f.owner.PostJSON("/admin/_action/products/publish", map[string]any{}).AssertStatus(404)
	// CanRun before validation: a body that would fail is still 403.
	f.other.PostJSON("/admin/_action/products/move", map[string]any{"key": f.prodKey(0), "reason": "x", "data": map[string]any{}}).AssertStatus(403)
	f.owner.PostJSON("/admin/_action/products/publish", map[string]any{"key": f.prodKey(1)}).AssertStatus(403)
	if productByID(t, f.c, f.prod[0]).Visible {
		t.Error("nothing should have run")
	}
}

func TestCustomActionRunsAndAnswers(t *testing.T) {
	f := actionShop(t)
	res := f.owner.PostJSON("/admin/_action/products/publish", map[string]any{"key": f.prodKey(0)}).AssertOK()
	assertSchema(t, "ActionResult", res.Body)
	sameJSON(t, []byte(res.Body), []byte(`{"notification":{"status":"success","title":"Đã đăng A nháp"}}`))
	if !productByID(t, f.c, f.prod[0]).Visible {
		t.Error("publish did not write")
	}
}

func TestCustomActionReasonAndFields(t *testing.T) {
	f := actionShop(t)
	post := func(body map[string]any) *webtest.Response {
		return f.owner.PostJSON("/admin/_action/products/move", body)
	}
	res := post(map[string]any{"key": f.prodKey(0), "reason": "  ngắn  ", "data": map[string]any{}}).AssertStatus(422)
	assertSchema(t, "ValidationError", res.Body)
	if !strings.Contains(res.Body, "Lý do cần ít nhất 10 ký tự.") {
		t.Errorf("short reason: %s", res.Body)
	}
	res = post(map[string]any{"key": f.prodKey(0), "reason": strings.Repeat("a", 1001)}).AssertStatus(422)
	if !strings.Contains(res.Body, "Lý do dài tối đa 1.000 ký tự.") {
		t.Errorf("long reason: %s", res.Body)
	}
	reason := "Khách đổi loại bánh"
	res = post(map[string]any{"key": f.prodKey(0), "reason": reason, "data": map[string]any{}}).AssertStatus(422)
	if !strings.Contains(res.Body, "category_id") {
		t.Errorf("missing field: %s", res.Body)
	}
	// Category 3 is outside the category resource's Query.
	res = post(map[string]any{"key": f.prodKey(0), "reason": reason, "data": map[string]any{"category_id": f.catKey(2)}}).AssertStatus(422)
	if !strings.Contains(res.Body, "Lựa chọn này không có trong danh sách.") {
		t.Errorf("hidden category: %s", res.Body)
	}
	if productByID(t, f.c, f.prod[0]).CategoryID != f.cat[0] {
		t.Error("a refused move wrote")
	}
	// A choice comes as text, like every select; the input type still reads it as a number.
	res = post(map[string]any{"key": f.prodKey(0), "reason": "  " + reason + " ", "data": map[string]any{"category_id": f.catKey(1)}}).AssertOK()
	if !strings.Contains(res.Body, "Đã chuyển: "+reason+`"`) {
		t.Errorf("trimmed reason expected: %s", res.Body)
	}
	if productByID(t, f.c, f.prod[0]).CategoryID != f.cat[1] {
		t.Error("move did not write")
	}
}

func TestCustomActionOutOfScopeRollsBack(t *testing.T) {
	f := actionShop(t)
	f.owner.PostJSON("/admin/_action/products/hide", map[string]any{"key": f.prodKey(0)}).AssertStatus(403)
	if productByID(t, f.c, f.prod[0]).Name != "A nháp" {
		t.Error("a write out of Query(user) was kept")
	}
}

func TestCustomBulkAction(t *testing.T) {
	f := actionShop(t)
	post := func(client *laraveltest.Client, ids ...string) *webtest.Response {
		return client.PostJSON("/admin/_action/products/show-all", map[string]any{"ids": ids})
	}
	post(f.owner).AssertStatus(422)
	many := make([]string, 101)
	for i := range many {
		many[i] = strings.Repeat("1", i+1)
	}
	post(f.owner, many...).AssertStatus(422)
	post(f.owner, f.prodKey(0), f.prodKey(4)).AssertStatus(404)
	res := post(f.other, f.prodKey(0)).AssertOK()
	sameJSON(t, []byte(res.Body), []byte(`{"notification":{"status":"warning","title":"Không bản ghi nào đã chọn được chạy thao tác này."}}`))
	// A failure part way rolls the whole batch back.
	post(f.owner, f.prodKey(0), f.prodKey(3)).AssertStatus(500)
	if productByID(t, f.c, f.prod[0]).Visible {
		t.Error("a failed batch wrote")
	}
	res = post(f.owner, f.prodKey(0), f.prodKey(1), f.prodKey(2)).AssertOK()
	assertSchema(t, "ActionResult", res.Body)
	sameJSON(t, []byte(res.Body), []byte(`{"notification":{"status":"warning","title":"Đã hiện sản phẩm",
		"body":"1 bản ghi không được chạy thao tác này nên đã bỏ qua."}}`))
	if !productByID(t, f.c, f.prod[0]).Visible || !productByID(t, f.c, f.prod[2]).Visible {
		t.Error("allowed records were not shown")
	}
}

func TestCustomHeaderAction(t *testing.T) {
	f := actionShop(t)
	f.other.PostJSON("/admin/_action/products/recount", map[string]any{}).AssertStatus(403)
	res := f.owner.PostJSON("/admin/_action/products/recount", map[string]any{}).AssertOK()
	if !strings.Contains(res.Body, "Đã đếm lại kho") {
		t.Errorf("header action: %s", res.Body)
	}
}

func TestRowsCarryCustomActionPermissions(t *testing.T) {
	f := actionShop(t)
	actionsOf := func(body string) map[string]map[string]bool {
		var page struct {
			Data []struct {
				Key string `json:"_key"`
				Can struct {
					Actions map[string]bool `json:"actions"`
				} `json:"_can"`
			} `json:"data"`
		}
		if err := json.Unmarshal([]byte(body), &page); err != nil {
			t.Fatal(err)
		}
		out := map[string]map[string]bool{}
		for _, row := range page.Data {
			out[row.Key] = row.Can.Actions
		}
		return out
	}
	got := actionsOf(f.owner.Get("/admin/_rows/products").AssertOK().Body)
	if want := map[string]bool{"hide": true, "move": true, "publish": true}; !maps.Equal(got[f.prodKey(0)], want) {
		t.Errorf("owner, draft: %v", got[f.prodKey(0)])
	}
	if want := map[string]bool{"hide": true, "move": true, "publish": false}; !maps.Equal(got[f.prodKey(1)], want) {
		t.Errorf("owner, shown: %v", got[f.prodKey(1)])
	}
	got = actionsOf(f.other.Get("/admin/_rows/products").AssertOK().Body)
	if want := map[string]bool{"hide": false, "move": false, "publish": false}; !maps.Equal(got[f.prodKey(0)], want) {
		t.Errorf("other: %v", got[f.prodKey(0)])
	}
}

func TestDialogFieldOptions(t *testing.T) {
	f := actionShop(t)
	res := f.owner.Get("/admin/_options/products/category_id?action=move&record=" + f.prodKey(0)).AssertOK()
	assertSchema(t, "Options", res.Body)
	sameJSON(t, []byte(res.Body), []byte(fmt.Sprintf(`{"data":[{"value":%q,"label":"Bánh kem"},{"value":%q,"label":"Bánh mì"}]}`, f.catKey(0), f.catKey(1))))
	f.other.Get("/admin/_options/products/category_id?action=move&record=" + f.prodKey(0)).AssertStatus(403)
	f.owner.Get("/admin/_options/products/category_id?action=nope&record=" + f.prodKey(0)).AssertStatus(404)
	f.owner.Get("/admin/_options/products/category_id?action=move").AssertStatus(404)
	f.owner.Get("/admin/_options/products/category_id?action=move&record=" + f.prodKey(4)).AssertStatus(404)
	f.owner.Get("/admin/_options/products/category_id?action=publish&record=" + f.prodKey(0)).AssertStatus(404)
}
