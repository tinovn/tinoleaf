package tinoleaf_test

// _relations: parent first, then child. The parent resource, its CanViewAny, the parent through its Query
// and CanView, the relation and its kind, CanViewAny of the child, then CanUpdate of the parent before any
// write (403 before 422). Children come from the child's Query narrowed to the parent, so a child of
// another parent or out of sight is 404; the server sets the foreign key itself.

import (
	"context"
	json "encoding/json/v2"
	"slices"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/auth"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func role(u *User) string {
	switch u.Email {
	case staffEmail:
		return "staff"
	case viewerEmail:
		return "viewer"
	}
	return "admin"
}

func allowRoles(roles ...string) func(context.Context, *User) error {
	return func(_ context.Context, u *User) error { return auth.Allow(slices.Contains(roles, role(u))) }
}

// relProducts are the products: staff see only the visible ones; admins and staff write them.
func relProducts() *tinoleaf.Resource[Product, User] {
	r := productsResource()
	r.Query = func(_ context.Context, u *User) *model.Builder[Product] {
		if role(u) == "staff" {
			return model.Query[Product]().Where("products.visible", "=", true)
		}
		return model.Query[Product]()
	}
	r.CanViewAny = allowRoles("admin", "staff", "viewer")
	r.CanCreate = allowRoles("admin", "staff")
	r.CanView = func(*Product) auth.Ability[User] { return allowRoles("admin", "staff", "viewer") }
	r.CanUpdate = func(*Product) auth.Ability[User] { return allowRoles("admin", "staff") }
	r.CanDelete = func(*Product) auth.Ability[User] { return allowRoles("admin") }
	return r
}

// shelves are the categories with their products; viewers read them, staff and admins change them, and
// nobody but an admin opens the category "Ẩn".
func shelves(products *tinoleaf.Resource[Product, User]) *tinoleaf.Resource[Category, User] {
	r := joinCategoryResource()
	r.Infolist = func(c *Category) *tinoleaf.Infolist {
		return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
	}
	r.Form = func(c *Category) *tinoleaf.Form {
		return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên"))
	}
	r.CanView = func(c *Category) auth.Ability[User] {
		return func(_ context.Context, u *User) error { return auth.Allow(role(u) == "admin" || c.Name != "Ẩn") }
	}
	r.CanUpdate = func(*Category) auth.Ability[User] { return allowRoles("admin", "staff") }
	r.Relations = []tinoleaf.RelationOf[Category, User]{
		tinoleaf.NewHasMany[Category, Product, User]("products", products, func(p *Product) any { return &p.CategoryID }).
			Title("Sản phẩm trong danh mục").
			Form(func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().
					Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
					Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá"))
			}),
		tinoleaf.NewHasMany[Category, Product, User]("read-only", products, func(p *Product) any { return &p.CategoryID }).
			Title("Chỉ xem"),
	}
	return r
}

type relationShop struct {
	c                       *laraveltest.Client
	admin, staff, viewer    *laraveltest.Client
	cakes, breads, internal string
	hidden                  string
}

func newRelationShop(t *testing.T) relationShop {
	t.Helper()
	products := relProducts()
	c := newApp(t, adminPanel().Resource(shelves(products)).Resource(products))
	category := func(name string) string {
		row := Category{Name: name}
		if err := model.Create(c.Context(), &row); err != nil {
			t.Fatal(err)
		}
		return strconv.FormatInt(row.ID, 10)
	}
	return relationShop{
		c:        c,
		admin:    c.ActingAs(makeUser(t, c, "admin@example.vn", true, false)),
		staff:    c.ActingAs(makeUser(t, c, staffEmail, true, false)),
		viewer:   c.ActingAs(makeUser(t, c, viewerEmail, true, false)),
		cakes:    category("Bánh kem"),
		breads:   category("Bánh mì"),
		internal: category("Nội bộ"),
		hidden:   category("Ẩn"),
	}
}

func (s relationShop) product(t *testing.T, name, category string, visible bool) string {
	t.Helper()
	id, _ := strconv.ParseInt(category, 10, 64)
	row := Product{Name: name, SKU: name, CategoryID: id, Price: 1000, Visible: visible}
	if err := model.Create(s.c.Context(), &row); err != nil {
		t.Fatal(err)
	}
	return strconv.FormatInt(row.ID, 10)
}

func (s relationShop) stored(t *testing.T, key string) (Product, bool) {
	t.Helper()
	id, _ := strconv.ParseInt(key, 10, 64)
	row, err := model.Query[Product]().Find(s.c.Context(), id)
	if err != nil {
		return Product{}, false
	}
	return row, true
}

func rowKeys(t *testing.T, body string) []string {
	t.Helper()
	var page struct {
		Data []map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(body), &page); err != nil {
		t.Fatal(err)
	}
	keys := []string{}
	for _, row := range page.Data {
		keys = append(keys, row["_key"].(string))
	}
	slices.Sort(keys)
	return keys
}

func TestRelationRowsAreTheParentsChildrenWithinTheUsersQuery(t *testing.T) {
	s := newRelationShop(t)
	shown := s.product(t, "Bánh dâu", s.cakes, true)
	unseen := s.product(t, "Bánh sô-cô-la", s.cakes, false)
	s.product(t, "Bánh mì que", s.breads, true)

	path := "/admin/_relations/categories/" + s.cakes + "/products/_rows"
	all := s.admin.Get(path).AssertOK()
	assertSchema(t, "Rows", all.Body)
	if got, want := rowKeys(t, all.Body), sortedKeys(shown, unseen); !slices.Equal(got, want) {
		t.Fatalf("admin rows = %v, want %v", got, want)
	}
	// Staff see only the visible products, as on the products page.
	if got := rowKeys(t, s.staff.Get(path).AssertOK().Body); !slices.Equal(got, []string{shown}) {
		t.Fatalf("staff rows = %v, want [%s]", got, shown)
	}
}

func TestRelationChecksRunParentFirstThenChild(t *testing.T) {
	s := newRelationShop(t)
	rows := func(key, relation string) string {
		return "/admin/_relations/categories/" + key + "/" + relation + "/_rows"
	}

	s.c.Get(rows(s.cakes, "products")).AssertStatus(401)
	s.admin.Get("/admin/_relations/nope/" + s.cakes + "/products/_rows").AssertStatus(404)
	// Out of the staff's Query: as if it did not exist.
	s.staff.Get(rows(s.internal, "products")).AssertStatus(404)
	s.admin.Get(rows("999999", "products")).AssertStatus(404)
	// In sight but not viewable.
	s.staff.Get(rows(s.hidden, "products")).AssertStatus(403)
	s.admin.Get(rows(s.cakes, "nope")).AssertStatus(404)
	// A belongs_to_many operation on a has_many relation.
	s.admin.PostJSON("/admin/_relations/categories/"+s.cakes+"/products/_attach", map[string]any{"id": "1"}).AssertStatus(404)
	// Viewers read the children but may not change the parent: 403 before the body is checked.
	s.viewer.Get(rows(s.cakes, "products")).AssertOK()
	s.viewer.PostJSON("/admin/_relations/categories/"+s.cakes+"/products/_records", map[string]any{}).AssertStatus(403)
	// A relation without a form creates nothing.
	s.admin.PostJSON("/admin/_relations/categories/"+s.cakes+"/read-only/_records", map[string]any{"name": "Bánh", "price": 1}).
		AssertStatus(404)
}

func TestRelationCreateSetsTheParentsKeyWhateverTheBodySends(t *testing.T) {
	s := newRelationShop(t)
	path := "/admin/_relations/categories/" + s.cakes + "/products/_records"

	invalid := s.admin.PostJSON(path, map[string]any{"price": 1}).AssertStatus(422)
	assertSchema(t, "ValidationError", invalid.Body)
	invalid.AssertJSONMissingPath("errors.category_id")

	created := s.admin.PostJSON(path, map[string]any{"name": "Bánh dâu", "price": 50000, "category_id": s.breads}).AssertStatus(201)
	assertSchema(t, "Saved", created.Body)
	key := created.JSON[tinoschema.Saved]().Key
	row, ok := s.stored(t, key)
	if !ok || strconv.FormatInt(row.CategoryID, 10) != s.cakes || row.Name != "Bánh dâu" {
		t.Fatalf("created product = %+v, want Bánh dâu under category %s", row, s.cakes)
	}
	// Without the key in the body, the required foreign key still passes.
	s.admin.PostJSON(path, map[string]any{"name": "Bánh chuối", "price": 1}).AssertStatus(201)
}

func TestRelationChildOfAnotherParentIsNotFound(t *testing.T) {
	s := newRelationShop(t)
	bread := s.product(t, "Bánh mì que", s.breads, false)
	cake := s.product(t, "Bánh dâu", s.cakes, false)

	foreign := "/admin/_relations/categories/" + s.cakes + "/products/_records/" + bread
	s.admin.PatchJSON(foreign, map[string]any{"name": "Đổi"}).AssertStatus(404)
	s.admin.DeleteJSON(foreign).AssertStatus(404)
	if row, _ := s.stored(t, bread); row.Name != "Bánh mì que" {
		t.Fatalf("product of another parent changed: %+v", row)
	}

	// An update keeps the child under its parent, whatever the body sends.
	own := "/admin/_relations/categories/" + s.cakes + "/products/_records/" + cake
	s.admin.PatchJSON(own, map[string]any{"name": "Bánh dâu tây", "category_id": s.breads}).AssertOK()
	row, _ := s.stored(t, cake)
	if row.Name != "Bánh dâu tây" || strconv.FormatInt(row.CategoryID, 10) != s.cakes {
		t.Fatalf("updated product = %+v, want Bánh dâu tây under category %s", row, s.cakes)
	}

	// Staff may not delete; a product out of their sight is 404.
	s.staff.DeleteJSON(own).AssertStatus(404)
	visible := s.product(t, "Bánh gối", s.cakes, true)
	s.staff.DeleteJSON("/admin/_relations/categories/" + s.cakes + "/products/_records/" + visible).AssertStatus(403)

	s.admin.DeleteJSON(own).AssertStatus(204)
	if _, ok := s.stored(t, cake); ok {
		t.Fatal("deleted product is still stored")
	}
}

// relCombos are the combos with the categories joined to them, which staff and admins attach and detach.
func relCombos(categories *tinoleaf.Resource[Category, User]) *tinoleaf.Resource[Combo, User] {
	r := comboResource(false)
	r.CanViewAny = allowRoles("admin", "staff", "viewer")
	r.CanUpdate = func(*Combo) auth.Ability[User] { return allowRoles("admin", "staff") }
	r.Relations = []tinoleaf.RelationOf[Combo, User]{
		tinoleaf.NewBelongsToMany[Combo, Category, User]("categories", "categories", categories, func(c *Category) *string { return &c.Name }),
	}
	return r
}

func newComboRelations(t *testing.T) (comboShop, *laraveltest.Client, *tinoleaf.Resource[Combo, User]) {
	t.Helper()
	categories := joinCategoryResource()
	categories.CanViewAny = allowRoles("admin", "staff")
	combos := relCombos(categories)
	c := newApp(t, adminPanel().Resource(combos).Resource(categories))
	category := func(name string) string {
		row := Category{Name: name}
		if err := model.Create(c.Context(), &row); err != nil {
			t.Fatal(err)
		}
		return strconv.FormatInt(row.ID, 10)
	}
	s := comboShop{
		c:        c,
		admin:    c.ActingAs(makeUser(t, c, "admin@example.vn", true, false)),
		staff:    c.ActingAs(makeUser(t, c, staffEmail, true, false)),
		cakes:    category("Bánh kem"),
		breads:   category("Bánh mì"),
		internal: category("Nội bộ"),
	}
	return s, c.ActingAs(makeUser(t, c, viewerEmail, true, false)), combos
}

func TestAttachOptionsLeaveOutJoinedAndHiddenRecords(t *testing.T) {
	s, viewer, _ := newComboRelations(t)
	combo := s.combo(t, s.cakes)
	path := "/admin/_relations/combos/" + combo + "/categories/_attach-options"

	options := s.staff.Get(path).AssertOK()
	assertSchema(t, "Options", options.Body)
	options.AssertExactJSON(map[string]any{"data": []any{map[string]any{"value": s.breads, "label": "Bánh mì"}}})
	s.staff.Get(path + "?q=kem").AssertOK().AssertExactJSON(map[string]any{"data": []any{}})
	s.staff.Get(path + "?q=" + strings.Repeat("a", 101)).AssertStatus(422)
	// Categories are not listed for viewers.
	viewer.Get(path).AssertStatus(403)
}

func TestAttachAndDetachChangeOnlyRecordsInSight(t *testing.T) {
	s, _, _ := newComboRelations(t)
	combo := s.combo(t, s.internal)
	attach := "/admin/_relations/combos/" + combo + "/categories/_attach"
	detach := "/admin/_relations/combos/" + combo + "/categories/_detach"

	s.staff.PostJSON(attach, map[string]any{"id": s.internal}).AssertStatus(404)
	s.staff.PostJSON(attach, map[string]any{"id": "999999"}).AssertStatus(404)
	attached := s.staff.PostJSON(attach, map[string]any{"id": s.cakes}).AssertOK()
	assertSchema(t, "ActionResult", attached.Body)
	attached.AssertJSONPath("notification.title", "Đã thêm danh mục")
	// Attaching twice keeps one row.
	s.staff.PostJSON(attach, map[string]any{"id": s.cakes}).AssertOK()
	s.staff.PostJSON(attach, map[string]any{"id": s.breads}).AssertOK()
	if got, want := s.joined(t, combo), sortedKeys(s.cakes, s.breads, s.internal); !slices.Equal(got, want) {
		t.Fatalf("joined = %v, want %v", got, want)
	}

	// Staff see only the joined categories in their sight.
	rows := s.staff.Get("/admin/_relations/combos/" + combo + "/categories/_rows").AssertOK()
	if got, want := rowKeys(t, rows.Body), sortedKeys(s.cakes, s.breads); !slices.Equal(got, want) {
		t.Fatalf("staff rows = %v, want %v", got, want)
	}

	many := make([]string, 101)
	for i := range many {
		many[i] = strconv.Itoa(i)
	}
	for _, ids := range [][]string{{}, many} {
		s.staff.PostJSON(detach, map[string]any{"ids": ids}).AssertStatus(422).
			AssertJSONPath("errors.ids.0", "Chọn từ 1 đến 100 bản ghi.")
	}
	// One out of sight fails the whole batch.
	s.staff.PostJSON(detach, map[string]any{"ids": []string{s.cakes, s.internal}}).AssertStatus(404)
	if got := s.joined(t, combo); len(got) != 3 {
		t.Fatalf("joined = %v after a refused detach", got)
	}

	s.staff.PostJSON(detach, map[string]any{"ids": []string{s.cakes, s.cakes}}).AssertOK().
		AssertJSONPath("notification.title", "Đã gỡ 1 danh mục")
	if got, want := s.joined(t, combo), sortedKeys(s.breads, s.internal); !slices.Equal(got, want) {
		t.Fatalf("joined = %v, want %v", got, want)
	}
	s.admin.PostJSON(detach, map[string]any{"ids": []string{s.internal}}).AssertOK()
	if got := s.joined(t, combo); !slices.Equal(got, []string{s.breads}) {
		t.Fatalf("joined = %v, want [%s]", got, s.breads)
	}
}

func TestEditAndViewPagesListTheRelationsTheUserMayUse(t *testing.T) {
	page := func(t *testing.T, c *laraveltest.Client, path string) tinoschema.Page {
		t.Helper()
		return pageOf(t, c.Get("/admin/_schema?page="+path).AssertOK().Body)
	}

	t.Run("has_many", func(t *testing.T) {
		s := newRelationShop(t)
		edit := page(t, s.admin, "categories/"+s.cakes+"/edit")
		if len(edit.Relations) != 2 || edit.Relations[0].Name != "products" || edit.Relations[0].Kind != tinoschema.RelationKindHasMany {
			t.Fatalf("edit relations = %+v", edit.Relations)
		}
		if got := edit.Relations[0].Can; got != (tinoschema.RelationCan{Create: true}) || edit.Relations[0].Form == nil {
			t.Fatalf("products relation can = %+v, form = %v", got, edit.Relations[0].Form)
		}
		// Without a form, nothing is created.
		if edit.Relations[1].Can.Create {
			t.Fatal("a relation without a form may not create")
		}
		// The view page is read-only for a relation that does not allow writes there.
		if view := page(t, s.admin, "categories/"+s.cakes); view.Relations[0].Can.Create {
			t.Fatal("view page relation may not create")
		}
		// Viewers may not change the category.
		if viewers := page(t, s.viewer, "categories/"+s.cakes); viewers.Relations[0].Can.Create {
			t.Fatal("viewer may not create")
		}
	})

	t.Run("belongs_to_many", func(t *testing.T) {
		combos, viewer, _ := newComboRelations(t)
		combo := combos.combo(t)
		staffPage := page(t, combos.staff, "combos/"+combo+"/edit")
		if len(staffPage.Relations) != 1 || staffPage.Relations[0].Can != (tinoschema.RelationCan{Attach: true, Detach: true}) {
			t.Fatalf("combo relations = %+v", staffPage.Relations)
		}
		// Categories are not listed for viewers: the relation is left out.
		if hidden := page(t, viewer, "combos/"+combo+"/edit"); len(hidden.Relations) != 0 {
			t.Fatalf("viewer combo relations = %+v", hidden.Relations)
		}
	})
}
