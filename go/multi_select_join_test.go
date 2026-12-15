package tinoleaf_test

// A NewMultiSelectRelation field reads and saves its join table within the related resource's Query: the
// edit form shows only the joined records the user may list, a save adds and removes only those, and a
// joined record the user may not see stays joined after their save.

import (
	"context"
	json "encoding/json/v2"
	"slices"
	"strconv"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/schema"
	"go.laravel.com/validation"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type Combo struct {
	ID         int64      `json:"id"`
	Name       string     `json:"name"`
	CreatedAt  time.Time  `json:"created_at"`
	UpdatedAt  time.Time  `json:"updated_at"`
	Categories []Category `json:"categories,omitzero" model:"belongs_to_many"`
}

type comboInput struct {
	Name        validation.Sometimes[string] `json:"name"`
	CategoryIDs []string                     `json:"category_ids"`
}

func createCombos(ctx context.Context) error {
	if err := schema.Create(ctx, "combos", func(t *schema.Blueprint) {
		t.ID()
		t.String("name")
		t.Timestamps()
	}); err != nil {
		return err
	}
	return schema.Create(ctx, "category_combo", func(t *schema.Blueprint) {
		t.BigInteger("category_id")
		t.BigInteger("combo_id")
	})
}

func joinCategoryResource() *tinoleaf.Resource[Category, User] {
	return &tinoleaf.Resource[Category, User]{
		Slug:        "categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name))
		},
		// Staff do not see the internal category.
		Query: func(_ context.Context, u *User) *model.Builder[Category] {
			if u.Email == staffEmail {
				return model.Query[Category]().Where("categories.name", "!=", "Nội bộ")
			}
			return model.Query[Category]()
		},
		CanViewAny: func(context.Context, *User) error { return nil },
		CanView:    func(*Category) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:  onlyAdmin,
		CanUpdate:  func(*Category) auth.Ability[User] { return onlyAdmin },
		CanDelete:  func(*Category) auth.Ability[User] { return onlyAdmin },
	}
}

func comboResource(dialog bool) *tinoleaf.Resource[Combo, User] {
	categories := func() *tinoleaf.MultiSelect {
		return tinoleaf.NewMultiSelectRelation("category_ids", "categories", func(c *Category) *string { return &c.Name }).Label("Danh mục")
	}
	allow := func(context.Context, *User) error { return nil }
	return &tinoleaf.Resource[Combo, User]{
		Slug:        "combos",
		Icon:        tinoschema.IconCube,
		Label:       "combo",
		PluralLabel: "Combo",
		Table: func(c *Combo) *tinoleaf.Table {
			t := tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
			if dialog {
				t.Action(tinoleaf.NewActionWithInput[comboInput, Combo, User]("regroup", "Đổi danh mục").
					Field(categories()).
					CanRun(func(*Combo) auth.Ability[User] { return allow }).
					Handle(func(_ tinoleaf.ActionContext[User], _ *Combo, _ comboInput) (tinoleaf.ActionOutcome, error) {
						return tinoleaf.ActionSuccess("ok"), nil
					}))
			}
			return t
		},
		Form: func(c *Combo) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required()).
				Field(categories())
		},
		Query:      func(context.Context, *User) *model.Builder[Combo] { return model.Query[Combo]() },
		CanViewAny: allow,
		CanView:    func(*Combo) auth.Ability[User] { return allow },
		CanCreate:  allow,
		CanUpdate:  func(*Combo) auth.Ability[User] { return allow },
		CanDelete: func(*Combo) auth.Ability[User] {
			return func(context.Context, *User) error { return auth.Deny("") }
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in comboInput) (*Combo, error) {
			combo := &Combo{Name: in.Name.Value}
			return combo, model.Create(ctx, combo)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, combo *Combo, in comboInput) error {
			if in.Name.Present {
				combo.Name = in.Name.Value
			}
			return model.Save(ctx, combo)
		}),
	}
}

type comboShop struct {
	c                       *laraveltest.Client
	admin, staff            *laraveltest.Client
	cakes, breads, internal string
}

func newComboShop(t *testing.T) comboShop {
	t.Helper()
	c := newApp(t, adminPanel().Resource(comboResource(false)).Resource(joinCategoryResource()))
	category := func(name string) string {
		row := Category{Name: name}
		if err := model.Create(c.Context(), &row); err != nil {
			t.Fatal(err)
		}
		return strconv.FormatInt(row.ID, 10)
	}
	return comboShop{
		c:        c,
		admin:    c.ActingAs(makeUser(t, c, "admin@example.vn", true, false)),
		staff:    c.ActingAs(makeUser(t, c, staffEmail, true, false)),
		cakes:    category("Bánh kem"),
		breads:   category("Bánh mì"),
		internal: category("Nội bộ"),
	}
}

// combo creates a combo joined to keys, and returns its key.
func (s comboShop) combo(t *testing.T, keys ...string) string {
	t.Helper()
	combo := Combo{Name: "Combo"}
	if err := model.Create(s.c.Context(), &combo); err != nil {
		t.Fatal(err)
	}
	if len(keys) > 0 {
		if err := model.Attach(s.c.Context(), &combo, "categories", keys...); err != nil {
			t.Fatal(err)
		}
	}
	return strconv.FormatInt(combo.ID, 10)
}

// joined are the keys of the categories joined to the combo with key, sorted.
func (s comboShop) joined(t *testing.T, key string) []string {
	t.Helper()
	id, _ := strconv.ParseInt(key, 10, 64)
	combo, err := model.Query[Combo]().With("categories").Find(s.c.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	keys := []string{}
	for _, category := range combo.Categories {
		keys = append(keys, strconv.FormatInt(category.ID, 10))
	}
	slices.Sort(keys)
	return keys
}

func sortedKeys(keys ...string) []string {
	slices.Sort(keys)
	return keys
}

func TestCreateJoinsTheChosenRecordsAndRefusesOneOutOfSight(t *testing.T) {
	s := newComboShop(t)
	refused := s.staff.PostJSON("/admin/_records/combos", map[string]any{"name": "Combo", "category_ids": []string{s.cakes, s.internal}})
	refused.AssertStatus(422)
	assertSchema(t, "ValidationError", refused.Body)
	if n, err := model.Query[Combo]().Count(s.c.Context()); err != nil || n != 0 {
		t.Fatalf("combos after a refused create = %d, %v", n, err)
	}

	created := s.staff.PostJSON("/admin/_records/combos", map[string]any{"name": "Combo", "category_ids": []string{s.cakes, s.breads}})
	created.AssertStatus(201)
	var saved tinoschema.Saved
	if err := json.Unmarshal([]byte(created.Body), &saved); err != nil {
		t.Fatal(err)
	}
	if got, want := s.joined(t, saved.Key), sortedKeys(s.cakes, s.breads); !slices.Equal(got, want) {
		t.Fatalf("joined = %v, want %v", got, want)
	}
}

func TestTheEditFormShowsOnlyJoinedRecordsTheUserMayList(t *testing.T) {
	s := newComboShop(t)
	key := s.combo(t, s.cakes, s.internal)
	read := func(as *laraveltest.Client) tinoschema.Record {
		res := as.Get("/admin/_records/combos/" + key).AssertOK()
		assertSchema(t, "Record", res.Body)
		var record tinoschema.Record
		if err := json.Unmarshal([]byte(res.Body), &record); err != nil {
			t.Fatal(err)
		}
		return record
	}
	keys := func(record tinoschema.Record) []string {
		list, _ := record.Data["category_ids"].AsStrings()
		return sortedKeys(list...)
	}

	admin := read(s.admin)
	if got, want := keys(admin), sortedKeys(s.cakes, s.internal); !slices.Equal(got, want) {
		t.Fatalf("admin keys = %v, want %v", got, want)
	}
	if got := admin.MultiLabels["category_ids"]; got[s.cakes] != "Bánh kem" || got[s.internal] != "Nội bộ" {
		t.Fatalf("admin labels = %v", got)
	}

	staff := read(s.staff)
	if got, want := keys(staff), []string{s.cakes}; !slices.Equal(got, want) {
		t.Fatalf("staff keys = %v, want %v", got, want)
	}
	if got := staff.MultiLabels["category_ids"]; len(got) != 1 || got[s.cakes] != "Bánh kem" {
		t.Fatalf("staff labels = %v", got)
	}
}

func TestASaveKeepsJoinedRecordsTheUserMayNotSee(t *testing.T) {
	s := newComboShop(t)
	key := s.combo(t, s.cakes, s.internal)
	path := "/admin/_records/combos/" + key
	expect := func(want ...string) {
		t.Helper()
		if got := s.joined(t, key); !slices.Equal(got, sortedKeys(want...)) {
			t.Fatalf("joined = %v, want %v", got, sortedKeys(want...))
		}
	}

	// The staff member swaps the cakes for the breads: the internal category, out of their sight, stays.
	s.staff.PatchJSON(path, map[string]any{"category_ids": []string{s.breads}}).AssertOK()
	expect(s.breads, s.internal)

	// Clearing the list removes only what they may see.
	s.staff.PatchJSON(path, map[string]any{"category_ids": []string{}}).AssertOK()
	expect(s.internal)

	// A body without the field leaves the join table alone.
	s.staff.PatchJSON(path, map[string]any{"name": "Combo mới"}).AssertOK()
	expect(s.internal)

	// A key out of their sight is refused, and nothing changes.
	s.staff.PatchJSON(path, map[string]any{"category_ids": []string{s.internal}}).AssertStatus(422)
	expect(s.internal)
}
