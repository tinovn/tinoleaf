package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/web"
	"go.laravel.com/webtest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func rowKeysFromJSON(t *testing.T, body string) []string {
	t.Helper()
	var rows tinoschema.Rows
	if err := json.Unmarshal([]byte(body), &rows); err != nil {
		t.Fatalf("decode rows: %v\nbody=%s", err, body)
	}
	out := make([]string, len(rows.Data))
	for i, r := range rows.Data {
		out[i] = r.Key
	}
	return out
}

func TestV18TableReorderAccessHookAndDefaultSort(t *testing.T) {
	res := &tinoleaf.Resource[V18Item, User]{
		Slug:        "v18-items",
		Label:       "mục",
		PluralLabel: "Mục",
		SoftDelete:  func(m *V18Item) **time.Time { return &m.DeletedAt },
		Query: func(context.Context, *User) *model.Builder[V18Item] {
			return model.Query[V18Item]().Where("title", "!=", "OutsideScope")
		},
		CanViewAny: func(_ context.Context, u *User) error {
			return auth.Allow(u.Email != "noview@example.vn")
		},
		CanView:   func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate: func(context.Context, *User) error { return nil },
		CanUpdate: func(m *V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				if u.Email == "partial@example.vn" && m.Title == "LockedRow" {
					return auth.Deny("no update on LockedRow")
				}
				return auth.Allow(u.Email != "noview@example.vn")
			}
		},
		CanDelete: func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(m *V18Item) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&m.Title).Sortable()).
				Reorderable(&m.Position).
				BeforeReorder(func(_ context.Context, _ *User, records []*V18Item) error {
					if len(records) > 0 && records[0].Title == "CannotBeFirst" {
						return &web.InputError{Fields: validation.Errors{{
							Field:    "keys",
							Messages: []string{"Không thể đặt mục này lên đầu."},
						}}}
					}
					return nil
				}).
				EditAction()
		},
	}

	plainRes := &tinoleaf.Resource[V18Tag, User]{
		Slug:        "v18-plain-tags",
		Label:       "nhãn",
		PluralLabel: "Nhãn",
		Query:       func(context.Context, *User) *model.Builder[V18Tag] { return model.Query[V18Tag]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate: func(*V18Tag) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table:     func(tg *V18Tag) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&tg.Name)) },
	}

	c := newApp(t, adminPanel().Resource(res).Resource(plainRes))
	makeUser(t, c, "admin@example.vn", true, false)
	makeUser(t, c, "noview@example.vn", true, false)
	makeUser(t, c, "partial@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	// Seed 3 live in-scope records, 1 outside Query(user), 1 soft-deleted (trashed).
	a := V18Item{Title: "Alpha", Position: 1}
	b := V18Item{Title: "LockedRow", Position: 2}
	d := V18Item{Title: "CannotBeFirst", Position: 3}
	outside := V18Item{Title: "OutsideScope", Position: 4}
	now := time.Now()
	trashed := V18Item{Title: "TrashedRow", Position: 5, DeletedAt: &now}
	for _, it := range []*V18Item{&a, &b, &d, &outside, &trashed} {
		if err := model.Create(c.Context(), it); err != nil {
			t.Fatal(err)
		}
	}
	ka, kb, kd := strconv.FormatInt(a.ID, 10), strconv.FormatInt(b.ID, 10), strconv.FormatInt(d.ID, 10)
	kOut, kTrash := strconv.FormatInt(outside.ID, 10), strconv.FormatInt(trashed.ID, 10)

	// Schema emits reorderable: true.
	schemaRes := c.Get("/admin/_schema?page=v18-items")
	schemaRes.AssertStatus(200)
	assertSchema(t, "Page", schemaRes.Body)
	var pg tinoschema.Page
	_ = json.Unmarshal([]byte(schemaRes.Body), &pg)
	if pg.Table == nil || !pg.Table.Reorderable {
		t.Fatalf("expected table.reorderable = true in _schema")
	}

	// Table without Reorderable returns 404.
	c.PostJSON("/admin/_records/v18-plain-tags/_reorder", map[string]any{"keys": []string{"1"}}).AssertStatus(404)

	// Default _rows sort is position ASC (a, b, d).
	rowsBefore := c.Get("/admin/_rows/v18-items")
	rowsBefore.AssertStatus(200)
	if got := rowKeysFromJSON(t, rowsBefore.Body); !slices.Equal(got, []string{ka, kb, kd}) {
		t.Fatalf("initial order = %v, want [%s %s %s]", got, ka, kb, kd)
	}

	// Reorder success: [kb, ka, kd] -> 204, _rows returns [kb, ka, kd].
	c.PostJSON("/admin/_records/v18-items/_reorder", map[string]any{"keys": []string{kb, ka, kd}}).AssertStatus(204)
	rowsAfter := c.Get("/admin/_rows/v18-items")
	rowsAfter.AssertStatus(200)
	if got := rowKeysFromJSON(t, rowsAfter.Body); !slices.Equal(got, []string{kb, ka, kd}) {
		t.Fatalf("reordered _rows = %v, want [%s %s %s]", got, kb, ka, kd)
	}

	// Explicit ?sort=title&dir=asc overrides default position sort: Alpha, CannotBeFirst, LockedRow.
	sorted := c.Get("/admin/_rows/v18-items?sort=title&dir=asc")
	sorted.AssertStatus(200)
	if got := rowKeysFromJSON(t, sorted.Body); !slices.Equal(got, []string{ka, kd, kb}) {
		t.Fatalf("explicit sort = %v, want [%s %s %s]", got, ka, kd, kb)
	}

	// BeforeReorder rejects placing CannotBeFirst at index 0 -> 422, nothing written!
	hookReject := c.PostJSON("/admin/_records/v18-items/_reorder", map[string]any{"keys": []string{kd, kb, ka}})
	hookReject.AssertStatus(422)
	rowsStill := c.Get("/admin/_rows/v18-items")
	if got := rowKeysFromJSON(t, rowsStill.Body); !slices.Equal(got, []string{kb, ka, kd}) {
		t.Fatalf("order changed after rejected BeforeReorder: got %v", got)
	}

	// Reorder access 422 cases: empty, duplicate, missing key, extra key, out-of-scope key, trashed key, > 200 keys.
	tooManyKeys := make([]string, 201)
	for i := range tooManyKeys {
		tooManyKeys[i] = fmt.Sprintf("%d", i+1)
	}
	for name, keys := range map[string][]string{
		"empty":         {},
		"duplicate":     {kb, kb, kd},
		"missing key":   {kb, ka},
		"extra unknown": {kb, ka, kd, "999999"},
		"outside scope": {kb, ka, kd, kOut},
		"trashed key":   {kb, ka, kd, kTrash},
		"too many":      tooManyKeys,
	} {
		t.Run("422/"+name, func(t *testing.T) {
			c.PostJSON("/admin/_records/v18-items/_reorder", map[string]any{"keys": keys}).AssertStatus(422)
		})
	}

	// 403 when user lacks CanUpdate on ONE record in scope.
	c.PostJSON("/admin/_logout", map[string]any{}).AssertStatus(204)
	signIn(t, c, "partial@example.vn", password)
	c.PostJSON("/admin/_records/v18-items/_reorder", map[string]any{"keys": []string{ka, kb, kd}}).AssertStatus(403)

	// 403 before 422 when user lacks CanViewAny (even with empty keys!).
	c.PostJSON("/admin/_logout", map[string]any{}).AssertStatus(204)
	signIn(t, c, "noview@example.vn", password)
	c.PostJSON("/admin/_records/v18-items/_reorder", map[string]any{"keys": []string{}}).AssertStatus(403)
}

func TestV18RelationReorderHasManyBelongsToManyAndAuth(t *testing.T) {
	childRes := &tinoleaf.Resource[V18GroupItem, User]{
		Slug:        "v18-group-items",
		Label:       "mục con",
		PluralLabel: "Mục con",
		SoftDelete:  func(m *V18GroupItem) **time.Time { return &m.DeletedAt },
		Query:       func(context.Context, *User) *model.Builder[V18GroupItem] { return model.Query[V18GroupItem]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18GroupItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate: func(m *V18GroupItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				if u.Email == "nochild@example.vn" && m.Title == "C2" {
					return auth.Deny("cannot update C2")
				}
				return auth.Allow(u.IsAdmin)
			}
		},
		CanDelete: func(*V18GroupItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(m *V18GroupItem) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title))
		},
	}

	// Child resource for belongs_to_many HAS Reorderable on its own Table to verify belongs_to_many strips it!
	tagRes := &tinoleaf.Resource[V18Tag, User]{
		Slug:        "v18-tags",
		Label:       "nhãn",
		PluralLabel: "Nhãn",
		Query:       func(context.Context, *User) *model.Builder[V18Tag] { return model.Query[V18Tag]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate: func(*V18Tag) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(tg *V18Tag) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&tg.Name)).Reorderable(&tg.Position)
		},
	}

	parentRes := &tinoleaf.Resource[V18Group, User]{
		Slug:        "v18-groups",
		Label:       "nhóm",
		PluralLabel: "Nhóm",
		SoftDelete:  func(g *V18Group) **time.Time { return &g.DeletedAt },
		Query:       func(context.Context, *User) *model.Builder[V18Group] { return model.Query[V18Group]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate: func(*V18Group) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				return auth.Allow(u.Email != "noparent@example.vn")
			}
		},
		CanDelete: func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(g *V18Group) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&g.Name)).EditAction()
		},
		Form: func(g *V18Group) *tinoleaf.Form { return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&g.Name)) },
		Relations: []tinoleaf.RelationOf[V18Group, User]{
			tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("items", childRes, func(ci *V18GroupItem) any { return &ci.GroupID }).
				Title("Mục con").
				Table(func(ci *V18GroupItem) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&ci.Title)).
						Reorderable(&ci.Position).
						BeforeReorder(func(_ context.Context, _ *User, records []*V18GroupItem) error {
							if len(records) > 0 && records[0].Stock == 0 {
								return &web.InputError{Fields: validation.Errors{{
									Field:    "keys",
									Messages: []string{"Không đưa mục hết hàng lên vị trí đầu."},
								}}}
							}
							return nil
						})
				}),
			tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("plain-items", childRes, func(ci *V18GroupItem) any { return &ci.GroupID }).
				Title("Không sắp xếp"),
			tinoleaf.NewBelongsToMany[V18Group, V18Tag, User]("tags", "tags", tagRes, func(tg *V18Tag) *string { return &tg.Name }).
				Title("Nhãn"),
		},
	}

	c := newApp(t, adminPanel().Resource(parentRes).Resource(childRes).Resource(tagRes))
	makeUser(t, c, "admin@example.vn", true, false)
	makeUser(t, c, "noparent@example.vn", true, false)
	makeUser(t, c, "nochild@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	g1 := V18Group{Name: "G1"}
	g2 := V18Group{Name: "G2"}
	_ = model.Create(c.Context(), &g1)
	_ = model.Create(c.Context(), &g2)
	c1 := V18GroupItem{GroupID: g1.ID, Title: "C1", Position: 1, Stock: 5}
	c2 := V18GroupItem{GroupID: g1.ID, Title: "C2", Position: 2, Stock: 3}
	c3 := V18GroupItem{GroupID: g1.ID, Title: "C3Zero", Position: 3, Stock: 0}
	other := V18GroupItem{GroupID: g2.ID, Title: "OtherParent", Position: 1, Stock: 5}
	for _, it := range []*V18GroupItem{&c1, &c2, &c3, &other} {
		if err := model.Create(c.Context(), it); err != nil {
			t.Fatal(err)
		}
	}
	gid := strconv.FormatInt(g1.ID, 10)
	k1, k2, k3, kOther := strconv.FormatInt(c1.ID, 10), strconv.FormatInt(c2.ID, 10), strconv.FormatInt(c3.ID, 10), strconv.FormatInt(other.ID, 10)

	// Edit page _schema shows items.table.reorderable=true, plain-items & belongs_to_many tags have reorderable=false.
	editSchema := c.Get("/admin/_schema?page=v18-groups/" + gid + "/edit")
	editSchema.AssertStatus(200)
	assertSchema(t, "Page", editSchema.Body)
	var pg tinoschema.Page
	_ = json.Unmarshal([]byte(editSchema.Body), &pg)
	for _, rm := range pg.Relations {
		switch rm.Name {
		case "items":
			if !rm.Table.Reorderable {
				t.Fatalf("expected has_many items reorderable=true")
			}
		case "plain-items", "tags":
			if rm.Table.Reorderable {
				t.Fatalf("expected relation %q reorderable=false", rm.Name)
			}
		}
	}

	// Non-reorderable has_many & belongs_to_many return 404.
	c.PostJSON("/admin/_relations/v18-groups/"+gid+"/plain-items/_reorder", map[string]any{"keys": []string{k1, k2, k3}}).AssertStatus(404)
	c.PostJSON("/admin/_relations/v18-groups/"+gid+"/tags/_reorder", map[string]any{"keys": []string{"1"}}).AssertStatus(404)

	// Reorder has_many children: [k2, k1, k3] -> 204, _rows reads [k2, k1, k3].
	c.PostJSON("/admin/_relations/v18-groups/"+gid+"/items/_reorder", map[string]any{"keys": []string{k2, k1, k3}}).AssertStatus(204)
	relRows := c.Get("/admin/_relations/v18-groups/" + gid + "/items/_rows")
	relRows.AssertStatus(200)
	if got := rowKeysFromJSON(t, relRows.Body); !slices.Equal(got, []string{k2, k1, k3}) {
		t.Fatalf("reordered relation rows = %v, want [%s %s %s]", got, k2, k1, k3)
	}

	// BeforeReorder blocks out-of-stock c3 at position 1 -> 422, DB unchanged.
	c.PostJSON("/admin/_relations/v18-groups/"+gid+"/items/_reorder", map[string]any{"keys": []string{k3, k2, k1}}).AssertStatus(422)
	relRowsAfter := c.Get("/admin/_relations/v18-groups/" + gid + "/items/_rows")
	if got := rowKeysFromJSON(t, relRowsAfter.Body); !slices.Equal(got, []string{k2, k1, k3}) {
		t.Fatalf("relation order changed after rejected BeforeReorder: %v", got)
	}

	// Child key of another parent -> 422.
	c.PostJSON("/admin/_relations/v18-groups/"+gid+"/items/_reorder", map[string]any{"keys": []string{k2, k1, k3, kOther}}).AssertStatus(422)

	// User without CanUpdate on one child -> 403.
	c.PostJSON("/admin/_logout", map[string]any{}).AssertStatus(204)
	signIn(t, c, "nochild@example.vn", password)
	c.PostJSON("/admin/_relations/v18-groups/"+gid+"/items/_reorder", map[string]any{"keys": []string{k1, k2, k3}}).AssertStatus(403)

	// User without CanUpdate on parent -> 403 before 422 (even with empty keys!).
	c.PostJSON("/admin/_logout", map[string]any{}).AssertStatus(204)
	signIn(t, c, "noparent@example.vn", password)
	c.PostJSON("/admin/_relations/v18-groups/"+gid+"/items/_reorder", map[string]any{"keys": []string{}}).AssertStatus(403)

	// The children of a record in the trash are read, not written, until the record is restored. Who may not
	// change the parent learns nothing about the trash.
	if err := model.Update(c.Context(), &g1, db.Values{"deleted_at": time.Now()}); err != nil {
		t.Fatal(err)
	}
	base := "/admin/_relations/v18-groups/" + gid
	c.DeleteJSON(base+"/items/_records/"+k1, map[string]any{}).AssertStatus(403)
	c.PostJSON("/admin/_logout", map[string]any{}).AssertStatus(204)
	signIn(t, c, "admin@example.vn", password)
	for name, res := range map[string]*webtest.Response{
		"create":  c.PostJSON(base+"/items/_records", map[string]any{"title": "Thêm"}),
		"update":  c.PatchJSON(base+"/items/_records/"+k1, map[string]any{"title": "Sửa"}),
		"delete":  c.DeleteJSON(base+"/items/_records/"+k1, map[string]any{}),
		"reorder": c.PostJSON(base+"/items/_reorder", map[string]any{"keys": []string{k1, k2, k3}}),
		"attach":  c.PostJSON(base+"/tags/_attach", map[string]any{"id": "1"}),
		"detach":  c.PostJSON(base+"/tags/_detach", map[string]any{"ids": []string{"1"}}),
		"options": c.Get(base + "/tags/_attach-options"),
	} {
		res.AssertStatus(409)
		assertSchema(t, "Error", res.Body)
		if !strings.Contains(res.Body, "Hãy khôi phục bản ghi đó trước.") {
			t.Errorf("%s: %s", name, res.Body)
		}
	}
	pg = tinoschema.Page{}
	_ = json.Unmarshal([]byte(c.Get("/admin/_schema?page=v18-groups/"+gid+"/edit").AssertOK().Body), &pg)
	for _, rm := range pg.Relations {
		if rm.Can.Create || rm.Can.Attach || rm.Can.Detach {
			t.Errorf("relation %q of a record in the trash offers a write: %+v", rm.Name, rm.Can)
		}
	}
	if got := rowKeysFromJSON(t, c.Get(base+"/items/_rows").AssertOK().Body); !slices.Equal(got, []string{k2, k1, k3}) {
		t.Fatalf("children of a record in the trash = %v", got)
	}
}

func TestV18ReorderBootChecks(t *testing.T) {
	type otherModel struct {
		ID int64
	}
	cases := map[string]struct {
		build func() *tinoleaf.Panel[User]
		want  string
	}{
		"BeforeReorder without Reorderable": {
			build: func() *tinoleaf.Panel[User] {
				r := &tinoleaf.Resource[V18Item, User]{
					Slug:        "v18-bad-1",
					Label:       "mục",
					PluralLabel: "Mục",
					Query:       func(context.Context, *User) *model.Builder[V18Item] { return model.Query[V18Item]() },
					CanViewAny:  func(context.Context, *User) error { return nil },
					CanView:     func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
					CanCreate:   func(context.Context, *User) error { return nil },
					CanUpdate:   func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
					CanDelete:   func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
					Table: func(m *V18Item) *tinoleaf.Table {
						return tinoleaf.NewTable().
							Column(tinoleaf.NewTextColumn(&m.Title)).
							BeforeReorder(func(context.Context, *User, []*V18Item) error { return nil })
					},
				}
				return adminPanel().Resource(r)
			},
			want: "BeforeReorder requires Reorderable",
		},
		"BeforeReorder model mismatch": {
			build: func() *tinoleaf.Panel[User] {
				r := &tinoleaf.Resource[V18Item, User]{
					Slug:        "v18-bad-2",
					Label:       "mục",
					PluralLabel: "Mục",
					Query:       func(context.Context, *User) *model.Builder[V18Item] { return model.Query[V18Item]() },
					CanViewAny:  func(context.Context, *User) error { return nil },
					CanView:     func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
					CanCreate:   func(context.Context, *User) error { return nil },
					CanUpdate:   func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
					CanDelete:   func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
					Table: func(m *V18Item) *tinoleaf.Table {
						return tinoleaf.NewTable().
							Column(tinoleaf.NewTextColumn(&m.Title)).
							Reorderable(&m.Position).
							BeforeReorder(func(context.Context, *User, []*otherModel) error { return nil })
					},
				}
				return adminPanel().Resource(r)
			},
			want: "BeforeReorder model type",
		},
		"BeforeReorder user mismatch": {
			build: func() *tinoleaf.Panel[User] {
				r := &tinoleaf.Resource[V18Item, User]{
					Slug:        "v18-bad-3",
					Label:       "mục",
					PluralLabel: "Mục",
					Query:       func(context.Context, *User) *model.Builder[V18Item] { return model.Query[V18Item]() },
					CanViewAny:  func(context.Context, *User) error { return nil },
					CanView:     func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
					CanCreate:   func(context.Context, *User) error { return nil },
					CanUpdate:   func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
					CanDelete:   func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
					Table: func(m *V18Item) *tinoleaf.Table {
						return tinoleaf.NewTable().
							Column(tinoleaf.NewTextColumn(&m.Title)).
							Reorderable(&m.Position).
							BeforeReorder(func(context.Context, *otherModel, []*V18Item) error { return nil })
					},
				}
				return adminPanel().Resource(r)
			},
			want: "BeforeReorder user type",
		},
	}

	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			err := panelError(t, tc.build())
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}
}

func TestV18FillFormFilteringAndRedirect(t *testing.T) {
	draftAction := tinoleaf.NewAction[V18Item, User]("draft", "Viết mô tả mẫu").
		CanRun(func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.Email == "admin@example.vn") }
		}).
		Handle(func(_ tinoleaf.ActionContext[User], it *V18Item) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Đã điền mô tả mẫu").FillForm(map[string]any{
				"title":        it.Title + " (mẫu)",
				"options_note": "Ghi chú mẫu",
				"hidden_note":  nil,
				"option_groups": []tinoschema.RepeaterItem{
					{"name": tinoschema.String("Kích cỡ").FieldValue()},
				},
				// Unknown keys NOT in the resource form must be dropped by the server!
				"secret_col": "should_drop",
				"extra_note": "not_in_form",
				"position":   999,
			}), nil
		})

	redirectAction := tinoleaf.NewAction[V18Item, User]("jump", "Chuyển trang").
		CanRun(func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } }).
		Handle(func(_ tinoleaf.ActionContext[User], _ *V18Item) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Đã chuyển").WithRedirect("v18-items"), nil
		})

	bulkAction := tinoleaf.NewBulkAction[V18Item, User]("bulk-fill", "Bulk fill").
		CanRun(func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } }).
		Handle(func(_ tinoleaf.ActionContext[User], _ []*V18Item) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Bulk").FillForm(map[string]any{"title": "strip-bulk"}), nil
		})

	headerAction := tinoleaf.NewHeaderAction[User]("header-fill", "Header fill").
		CanRun(func(context.Context, *User) error { return nil }).
		Handle(func(tinoleaf.ActionContext[User]) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Header").FillForm(map[string]any{"title": "strip-header"}), nil
		})

	res := &tinoleaf.Resource[V18Item, User]{
		Slug:        "v18-items",
		Label:       "mục",
		PluralLabel: "Mục",
		Query:       func(context.Context, *User) *model.Builder[V18Item] { return model.Query[V18Item]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate: func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(m *V18Item) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&m.Title)).
				Action(draftAction).
				Action(redirectAction).
				BulkAction(bulkAction).
				HeaderAction(headerAction)
		},
		HeaderActions: []tinoleaf.RecordAction[V18Item, User]{draftAction},
		Form: func(m *V18Item) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&m.Title).Required()).
				Field(tinoleaf.NewTextInput(&m.OptionsNote)).
				Field(tinoleaf.NewTextInput(&m.HiddenNote)).
				Field(tinoleaf.NewRepeater(&m.OptionGroups).Field(tinoleaf.NewInputText("name", "Name")))
		},
	}

	// Resource with NO form must strip fill_form even on single-record actions.
	noFormRes := &tinoleaf.Resource[V18Tag, User]{
		Slug:        "v18-noform",
		Label:       "nhãn",
		PluralLabel: "Nhãn",
		Query:       func(context.Context, *User) *model.Builder[V18Tag] { return model.Query[V18Tag]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate:   func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanDelete:   func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(tg *V18Tag) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&tg.Name)).
				Action(
					tinoleaf.NewAction[V18Tag, User]("ping", "Ping").
						CanRun(func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } }).
						Handle(func(_ tinoleaf.ActionContext[User], _ *V18Tag) (tinoleaf.ActionOutcome, error) {
							return tinoleaf.ActionSuccess("Pong").FillForm(map[string]any{"name": "should-drop"}), nil
						}),
				)
		},
	}

	c := newApp(t, adminPanel().Resource(res).Resource(noFormRes))
	makeUser(t, c, "admin@example.vn", true, false)
	makeUser(t, c, "staff@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	it := V18Item{Title: "Bánh kem", Kind: "question", Status: "active"}
	_ = model.Create(c.Context(), &it)
	kid := strconv.FormatInt(it.ID, 10)

	tg := V18Tag{Name: "Tag1"}
	_ = model.Create(c.Context(), &tg)
	tid := strconv.FormatInt(tg.ID, 10)

	// 1. Single-record action keeps declared form fields and drops unknown keys.
	resDraft := c.PostJSON("/admin/_action/v18-items/draft", map[string]any{"key": kid})
	resDraft.AssertStatus(200)
	assertSchema(t, "ActionResult", resDraft.Body)
	var out tinoschema.ActionResult
	if err := json.Unmarshal([]byte(resDraft.Body), &out); err != nil {
		t.Fatal(err)
	}
	if len(out.FillForm) != 4 {
		t.Fatalf("fill_form keys = %d (%v), want 4 declared form fields", len(out.FillForm), out.FillForm)
	}
	if string(out.FillForm["title"].Raw()) != `"Bánh kem (mẫu)"` {
		t.Fatalf("fill_form.title = %s", out.FillForm["title"].Raw())
	}
	if !out.FillForm["hidden_note"].IsNull() {
		t.Fatalf("fill_form.hidden_note = %s, want null", out.FillForm["hidden_note"].Raw())
	}
	for _, dropped := range []string{"secret_col", "extra_note", "position"} {
		if _, found := out.FillForm[dropped]; found {
			t.Fatalf("unknown key %q must be dropped from fill_form", dropped)
		}
	}

	// 2. Single-record action on resource without Form drops fill_form.
	resNoForm := c.PostJSON("/admin/_action/v18-noform/ping", map[string]any{"key": tid})
	resNoForm.AssertStatus(200)
	assertSchema(t, "ActionResult", resNoForm.Body)
	var outNoForm tinoschema.ActionResult
	_ = json.Unmarshal([]byte(resNoForm.Body), &outNoForm)
	if len(outNoForm.FillForm) != 0 {
		t.Fatalf("resource without form must omit fill_form, got %v", outNoForm.FillForm)
	}

	// 3. Bulk action strips fill_form.
	resBulk := c.PostJSON("/admin/_action/v18-items/bulk-fill", map[string]any{"ids": []string{kid}})
	resBulk.AssertStatus(200)
	assertSchema(t, "ActionResult", resBulk.Body)
	var outBulk tinoschema.ActionResult
	_ = json.Unmarshal([]byte(resBulk.Body), &outBulk)
	if len(outBulk.FillForm) != 0 {
		t.Fatalf("bulk action must strip fill_form, got %v", outBulk.FillForm)
	}

	// 4. List header action strips fill_form.
	resHeader := c.PostJSON("/admin/_action/v18-items/header-fill", map[string]any{})
	resHeader.AssertStatus(200)
	assertSchema(t, "ActionResult", resHeader.Body)
	var outHeader tinoschema.ActionResult
	_ = json.Unmarshal([]byte(resHeader.Body), &outHeader)
	if len(outHeader.FillForm) != 0 {
		t.Fatalf("list header action must strip fill_form, got %v", outHeader.FillForm)
	}

	// 5. WithRedirect emits redirect and validates against ActionResult schema.
	resRedir := c.PostJSON("/admin/_action/v18-items/jump", map[string]any{"key": kid})
	resRedir.AssertStatus(200)
	assertSchema(t, "ActionResult", resRedir.Body)
	var outRedir tinoschema.ActionResult
	_ = json.Unmarshal([]byte(resRedir.Body), &outRedir)
	if outRedir.Redirect != "v18-items" {
		t.Fatalf("redirect = %q, want \"v18-items\"", outRedir.Redirect)
	}

	// 6. 403 before 422 on custom action when CanRun denies.
	c.PostJSON("/admin/_logout", map[string]any{}).AssertStatus(204)
	signIn(t, c, "staff@example.vn", password)
	c.PostJSON("/admin/_action/v18-items/draft", map[string]any{
		"key":    kid,
		"reason": strings.Repeat("x", 1500),
	}).AssertStatus(403)
}
