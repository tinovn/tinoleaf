package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"strconv"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type Category struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Secret struct {
	ID int64 `json:"id"`
}

type categoryInput struct {
	Name string `json:"name"`
}

// staffEmail is an admin who may open the panel but holds no permission on the test resources, so tests
// reach the resource policies past the panel gate.
const staffEmail = "staff@example.vn"

func isAdmin(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin && u.Email != staffEmail) }

func categoriesResource(create bool) *tinoleaf.Resource[Category, User] {
	r := &tinoleaf.Resource[Category, User]{
		Slug: "categories", Icon: tinoschema.IconTag, Label: "danh mục", PluralLabel: "Danh mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên").Searchable()).EditAction()
		},
		Form: func(c *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		// "Ẩn", "Kín" and "Bánh kem ngoài" are outside every user's scope.
		Query: func(context.Context, *User) *model.Builder[Category] {
			return model.Query[Category]().
				Where("name", "<>", "Ẩn").
				Where("name", "<>", "Kín").
				Where("name", "<>", "Bánh kem ngoài")
		},
		CanViewAny: isAdmin, CanCreate: isAdmin,
		CanView: func(c *Category) auth.Ability[User] {
			return func(context.Context, *User) error {
				return auth.Allow(c.Name != "Bánh mì" && c.Name != "Bánh kem ẩn")
			}
		},
		CanUpdate: func(*Category) auth.Ability[User] { return isAdmin },
		CanDelete: func(*Category) auth.Ability[User] {
			return func(context.Context, *User) error { return auth.Allow(false) }
		},
		NavigationBadge: func(ctx context.Context, _ *User) (int64, error) {
			n, err := model.Query[Category]().Count(ctx)
			return int64(n), err
		},
	}
	if create {
		r.Create = tinoleaf.CreateWith(func(ctx context.Context, _ *User, in categoryInput) (*Category, error) {
			c := Category{Name: in.Name}
			return &c, model.Create(ctx, &c)
		})
	}
	return r
}

func nobody(context.Context, *User) error { return auth.Allow(false) }

func secretsResource() *tinoleaf.Resource[Secret, User] {
	never := func(*Secret) auth.Ability[User] { return nobody }
	return &tinoleaf.Resource[Secret, User]{
		Slug: "secrets", Label: "bí mật", PluralLabel: "Bí mật",
		Table:      func(s *Secret) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewNumberColumn(&s.ID)) },
		Query:      func(context.Context, *User) *model.Builder[Secret] { return model.Query[Secret]() },
		CanViewAny: nobody, CanCreate: nobody, CanView: never, CanUpdate: never, CanDelete: never,
	}
}

func shopPanel(create bool) *tinoleaf.Panel[User] {
	return adminPanel().NavigationGroup("Hàng hoá").Resource(categoriesResource(create)).
		NavigationGroup("Kín").Resource(secretsResource())
}

func pageOf(t *testing.T, body string) tinoschema.Page {
	t.Helper()
	assertSchema(t, "Page", body)
	var page tinoschema.Page
	if err := json.Unmarshal([]byte(body), &page); err != nil {
		t.Fatal(err)
	}
	return page
}

func TestSchemaPages(t *testing.T) {
	c := newApp(t, shopPanel(true))
	admin := makeUser(t, c, "admin@example.vn", true, false)
	var cats [3]Category
	for i, name := range []string{"Bánh kem", "Bánh mì", "Ẩn"} {
		cats[i] = Category{Name: name}
		if err := model.Create(c.Context(), &cats[i]); err != nil {
			t.Fatal(err)
		}
	}
	id1 := strconv.FormatInt(cats[0].ID, 10)
	id2 := strconv.FormatInt(cats[1].ID, 10)
	id3 := strconv.FormatInt(cats[2].ID, 10)
	a := c.ActingAs(admin)

	dashboard := pageOf(t, a.Get("/admin/_schema").AssertOK().Body)
	if dashboard.Page.Kind != tinoschema.PageKindDashboard || dashboard.Page.Title != "Tổng quan" {
		t.Errorf("dashboard %+v", dashboard.Page)
	}
	nav, _ := json.Marshal(dashboard.Navigation)
	sameJSON(t, nav, []byte(`[{"items":[{"label":"Tổng quan","page":"","icon":"gauge"}]},
		{"label":"Hàng hoá","items":[{"label":"Danh mục","page":"categories","icon":"tag","badge":3}]}]`))

	list := pageOf(t, a.Get("/admin/_schema?page=categories").AssertOK().Body)
	if list.Page.Kind != tinoschema.PageKindList || list.Table == nil || list.Page.Title != "Danh mục" ||
		list.Page.Can != (tinoschema.Can{Create: true, Update: true}) || list.Page.Resource.SingularLabel != "danh mục" {
		t.Errorf("list %+v", list.Page)
	}
	create := pageOf(t, a.Get("/admin/_schema?page=categories/create").AssertOK().Body)
	if create.Page.Kind != tinoschema.PageKindCreate || create.Page.Title != "Thêm danh mục" || create.Form == nil {
		t.Errorf("create %+v", create.Page)
	}
	edit := pageOf(t, a.Get("/admin/_schema?page=categories/"+id1+"/edit").AssertOK().Body)
	if edit.Page.Kind != tinoschema.PageKindEdit || edit.Page.RecordKey != id1 || edit.Page.Title != "Bánh kem" ||
		edit.Page.Can != (tinoschema.Can{}) { // no Update writer, CanDelete refuses
		t.Errorf("edit %+v", edit.Page)
	}

	for page, status := range map[string]int{
		"categories/0" + id1 + "/edit": 404, // one record, one URL
		"categories/" + id3 + "/edit":  404, // outside Query: as if it did not exist
		"categories/999999/edit":       404,
		"categories/" + id2 + "/edit":  403, // CanView refuses
		"secrets":                      403,
		"secrets/create":               403,
		"secrets/1/edit":               403, // CanViewAny first: no hint about which keys exist
		"nothing":                      404,
		"categories/" + id1 + "/show":  404,
	} {
		res := a.Get("/admin/_schema?page=" + page).AssertStatus(status)
		assertSchema(t, "Error", res.Body)
	}

	user := makeUser(t, c, "user@example.vn", false, false)
	c.ActingAs(user).Get("/admin/_schema").AssertForbidden()
}

func TestNoCreatePageWithoutCreate(t *testing.T) {
	c := newApp(t, shopPanel(false))
	admin := makeUser(t, c, "admin@example.vn", true, false)
	a := c.ActingAs(admin)
	list := pageOf(t, a.Get("/admin/_schema?page=categories").AssertOK().Body)
	if list.Page.Can.Create {
		t.Errorf("can.create without Create")
	}
	a.Get("/admin/_schema?page=categories/create").AssertForbidden()
}
