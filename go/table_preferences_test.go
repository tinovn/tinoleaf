package tinoleaf_test

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/webtest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func customizableProductResource(allowViewAny func(context.Context, *User) error) *tinoleaf.Resource[Product, User] {
	return &tinoleaf.Resource[Product, User]{
		Slug:        "products",
		Label:       "sản phẩm",
		PluralLabel: "Sản phẩm",
		Icon:        tinoschema.IconCube,
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Customizable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên").Searchable().Sortable()).
				Column(tinoleaf.NewTextColumn(&p.SKU).Label("SKU").Mono()).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").Sortable()).
				Column(tinoleaf.NewToggleColumn(&p.Visible).Label("Hiện")).
				DefaultHidden("sku")
		},
		Query: func(_ context.Context, _ *User) *model.Builder[Product] {
			return model.Query[Product]()
		},
		CanViewAny: allowViewAny,
		CanView: func(*Product) auth.Ability[User] {
			return func(context.Context, *User) error { return auth.Allow(true) }
		},
		CanCreate: func(context.Context, *User) error { return auth.Allow(false) },
		CanUpdate: func(*Product) auth.Ability[User] {
			return func(context.Context, *User) error { return auth.Allow(false) }
		},
		CanDelete: func(*Product) auth.Ability[User] {
			return func(context.Context, *User) error { return auth.Allow(false) }
		},
	}
}

func plainCategoryResource() *tinoleaf.Resource[Category, User] {
	return &tinoleaf.Resource[Category, User]{
		Slug:        "categories",
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Icon:        tinoschema.IconTag,
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
		},
		Query: func(_ context.Context, _ *User) *model.Builder[Category] {
			return model.Query[Category]()
		},
		CanViewAny: func(context.Context, *User) error { return auth.Allow(true) },
		CanView: func(*Category) auth.Ability[User] {
			return func(context.Context, *User) error { return auth.Allow(true) }
		},
		CanCreate: func(context.Context, *User) error { return auth.Allow(false) },
		CanUpdate: func(*Category) auth.Ability[User] {
			return func(context.Context, *User) error { return auth.Allow(false) }
		},
		CanDelete: func(*Category) auth.Ability[User] {
			return func(context.Context, *User) error { return auth.Allow(false) }
		},
	}
}

func decodePref(t *testing.T, res *webtest.Response) tinoschema.TablePreferencePayload {
	t.Helper()
	var payload tinoschema.TablePreferencePayload
	if err := json.Unmarshal([]byte(res.Body), &payload); err != nil {
		t.Fatalf("decode TablePreferencePayload: %v\nbody: %s", err, res.Body)
	}
	return payload
}

func TestTablePreferencesBootCheckRejectsInvalidDeclarations(t *testing.T) {
	makeCatPanel := func(tableFn func(*Category) *tinoleaf.Table) *tinoleaf.Panel[User] {
		return tinoleaf.NewPanel[User]("admin").
			Access(func(context.Context, *User) error { return auth.Allow(true) }).
			Resource(&tinoleaf.Resource[Category, User]{
				Slug:        "cats",
				Label:       "danh mục",
				PluralLabel: "Danh mục",
				Icon:        tinoschema.IconTag,
				Table:       tableFn,
				Query:       func(_ context.Context, _ *User) *model.Builder[Category] { return model.Query[Category]() },
				CanViewAny:  func(context.Context, *User) error { return auth.Allow(true) },
				CanView: func(*Category) auth.Ability[User] {
					return func(context.Context, *User) error { return auth.Allow(true) }
				},
				CanCreate: func(context.Context, *User) error { return auth.Allow(false) },
				CanUpdate: func(*Category) auth.Ability[User] {
					return func(context.Context, *User) error { return auth.Allow(false) }
				},
				CanDelete: func(*Category) auth.Ability[User] {
					return func(context.Context, *User) error { return auth.Allow(false) }
				},
			})
	}

	cases := []struct {
		name    string
		panel   *tinoleaf.Panel[User]
		wantSub string
	}{
		{
			name: "unknown default_hidden column",
			panel: makeCatPanel(func(c *Category) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Customizable().
					Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).
					DefaultHidden("ghost_col")
			}),
			wantSub: "`default_hidden` names unknown column `ghost_col`; declare the column on this table first.",
		},
		{
			name: "default_hidden without customizable",
			panel: makeCatPanel(func(c *Category) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).
					DefaultHidden("name")
			}),
			wantSub: "`default_hidden` requires `customizable()` on the same table.",
		},
		{
			name: "duplicate default_hidden column",
			panel: makeCatPanel(func(c *Category) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Customizable().
					Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).
					Column(tinoleaf.NewDateColumn(&c.CreatedAt).Label("Ngày tạo")).
					DefaultHidden("created_at", "created_at")
			}),
			wantSub: "`default_hidden` lists column `created_at` more than once; remove duplicate names.",
		},
		{
			name: "locked column in default_hidden",
			panel: makeCatPanel(func(c *Category) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Customizable().
					Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).
					Column(tinoleaf.NewDateColumn(&c.CreatedAt).Label("Ngày tạo")).
					DefaultHidden("name")
			}),
			wantSub: "column `name` cannot be both locked and in `default_hidden`.",
		},
		{
			name: "unknown locked column",
			panel: makeCatPanel(func(c *Category) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Customizable().
					Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).
					LockedColumns("missing")
			}),
			wantSub: "`locked_columns` names unknown column `missing`; declare the column on this table first.",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := bootError(tc.panel)
			if err == nil {
				t.Fatalf("expected boot check error containing %q, got nil", tc.wantSub)
			}
			if !strings.Contains(err.Error(), tc.wantSub) {
				t.Fatalf("boot error %q does not contain %q", err.Error(), tc.wantSub)
			}
		})
	}

	// Custom page PageTable also checks DefaultHidden.
	prodRes := customizableProductResource(func(context.Context, *User) error { return auth.Allow(true) })
	badPage := tinoleaf.NewCustomPage[User]("bad-ops", "Lỗi").
		CanAccess(func(context.Context, *User) error { return auth.Allow(true) }).
		Table(tinoleaf.NewPageTable[Product, User]("t1", "Bảng", prodRes).Table(func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Customizable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên")).
				DefaultHidden("nope")
		}))
	err := bootError(tinoleaf.NewPanel[User]("admin").
		Access(func(context.Context, *User) error { return auth.Allow(true) }).
		Resource(prodRes).
		CustomPage(badPage))
	if err == nil || !strings.Contains(err.Error(), "`default_hidden` names unknown column `nope`; declare the column on this table first.") {
		t.Fatalf("unexpected custom page boot error: %v", err)
	}
}

func TestTablePreferencesAccessIsolationValidationAndDrift(t *testing.T) {
	allowNotViewer := func(_ context.Context, u *User) error {
		return auth.Allow(!strings.HasPrefix(u.Email, "viewer@"))
	}
	prodRes := customizableProductResource(allowNotViewer)
	opsPage := tinoleaf.NewCustomPage[User]("ops-board", "Vận hành").
		CanAccess(func(_ context.Context, u *User) error {
			return auth.Allow(strings.HasPrefix(u.Email, "admin@"))
		}).
		Table(tinoleaf.NewPageTable[Product, User]("featured", "Sản phẩm nổi bật", prodRes).Table(func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				CustomizableCompact().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên")).
				Column(tinoleaf.NewTextColumn(&p.SKU).Label("SKU")).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá")).
				DefaultHidden("sku")
		}))

	adminP := tinoleaf.NewPanel[User]("admin").
		Access(viewPanel).
		TablePreferences().
		Resource(prodRes).
		Resource(plainCategoryResource()).
		CustomPage(opsPage)
	whP := tinoleaf.NewPanel[User]("warehouse").
		Access(viewPanel).
		Resource(customizableProductResource(allowNotViewer))
	branchP := tinoleaf.NewPanel[User]("branch").
		Access(viewPanel).
		TablePreferences().
		Resource(customizableProductResource(allowNotViewer))

	c := newApp(t, adminP, whP, branchP)
	adminU := makeUser(t, c, "admin@example.vn", true, false)
	staffU := makeUser(t, c, "staff@example.vn", true, false)
	viewerU := makeUser(t, c, "viewer@example.vn", true, false)
	customerU := makeUser(t, c, "customer@example.vn", false, false)

	admin := c.ActingAs(adminU)
	staff := c.ActingAs(staffU)
	viewer := c.ActingAs(viewerU)
	customer := c.ActingAs(customerU)

	// 401 guest, 403 customer
	c.Get("/admin/_table-preferences/products").AssertStatus(401)
	customer.Get("/admin/_table-preferences/products").AssertStatus(403)

	// Panel without TablePreferences -> 404 and schema omits persisted
	admin.Get("/warehouse/_table-preferences/products").AssertStatus(404)
	whSchema := admin.Get("/warehouse/_schema?page=products").AssertOK()
	assertSchema(t, "Page", whSchema.Body)
	if strings.Contains(whSchema.Body, `"persisted"`) {
		t.Fatalf("warehouse schema should omit persisted: %s", whSchema.Body)
	}

	// Panel with TablePreferences -> schema emits persisted: true
	adminSchema := admin.Get("/admin/_schema?page=products").AssertOK()
	assertSchema(t, "Page", adminSchema.Body)
	adminSchema.AssertJSONPath("table.customizable.persisted", true)

	// Unknown / non-customizable -> 404
	admin.Get("/admin/_table-preferences/unknown").AssertStatus(404)
	admin.Get("/admin/_table-preferences/categories").AssertStatus(404)

	// 403 beats 422 when CanViewAny denies
	viewer.Get("/admin/_table-preferences/products").AssertStatus(403)
	viewer.PutJSON("/admin/_table-preferences/products", map[string]any{"bad": true}).AssertStatus(403)
	viewer.Delete("/admin/_table-preferences/products").AssertStatus(403)

	// Default GET
	initRes := admin.Get("/admin/_table-preferences/products").AssertOK()
	assertSchema(t, "TablePreferencePayload", initRes.Body)
	initPref := decodePref(t, initRes)
	if initPref.Density != tinoschema.TableDensityDefault || len(initPref.HiddenColumns) != 1 || initPref.HiddenColumns[0] != "sku" {
		t.Fatalf("unexpected default pref: %+v", initPref)
	}

	// PUT saves and returns 200
	savedRes := admin.PutJSON("/admin/_table-preferences/products", map[string]any{
		"column_order":   []string{"name", "price", "visible", "sku"},
		"hidden_columns": []string{"price"},
		"density":        "compact",
	}).AssertOK()
	assertSchema(t, "TablePreferencePayload", savedRes.Body)
	savedPref := decodePref(t, savedRes)
	if savedPref.Density != tinoschema.TableDensityCompact || len(savedPref.HiddenColumns) != 1 || savedPref.HiddenColumns[0] != "price" {
		t.Fatalf("unexpected saved pref: %+v", savedPref)
	}

	// User isolation + panel isolation
	staffPref := decodePref(t, staff.Get("/admin/_table-preferences/products").AssertOK())
	if staffPref.Density != tinoschema.TableDensityDefault {
		t.Fatalf("staff leaked admin density: %+v", staffPref)
	}
	branchPref := decodePref(t, admin.Get("/branch/_table-preferences/products").AssertOK())
	if branchPref.Density != tinoschema.TableDensityDefault {
		t.Fatalf("branch leaked admin density: %+v", branchPref)
	}

	// Deploy drift: stale column in DB is filtered out silently, locked column stripped from hidden, new columns appended
	if _, err := db.Table(tinoleaf.TablePreferencesTable).
		Where("panel_id", "=", "admin").
		Where("user_id", "=", adminU.AuthIdentifier()).
		Where("table_key", "=", "products").
		Update(c.Context(), db.Values{
			"column_order":   `["legacy_col","price","name"]`,
			"hidden_columns": `["legacy_col","name","price"]`,
		}); err != nil {
		t.Fatal(err)
	}
	driftRes := admin.Get("/admin/_table-preferences/products").AssertOK()
	assertSchema(t, "TablePreferencePayload", driftRes.Body)
	driftPref := decodePref(t, driftRes)
	if strings.Join(driftPref.ColumnOrder, ",") != "price,name,sku,visible" ||
		strings.Join(driftPref.HiddenColumns, ",") != "price" {
		t.Fatalf("unexpected drifted pref: %+v", driftPref)
	}

	// Validation 422 cases
	badPayloads := []map[string]any{
		{"column_order": []string{"name"}, "hidden_columns": []string{"name"}, "density": "default"},
		{"column_order": []string{"name", "password"}, "hidden_columns": []string{}, "density": "default"},
		{"column_order": []string{"name", "name"}, "hidden_columns": []string{}, "density": "default"},
		{"column_order": []string{"name"}, "hidden_columns": []string{}, "density": "dense"},
		{"column_order": []string{"name"}, "hidden_columns": []string{}, "density": "default", "user_id": "999"},
		{"column_order": []string{strings.Repeat("a", 17*1024)}, "hidden_columns": []string{}, "density": "default"},
	}
	for i, bad := range badPayloads {
		admin.PutJSON("/admin/_table-preferences/products", bad).AssertStatus(422)
		_ = i
	}

	// Custom page table block
	staff.Get("/admin/_table-preferences/page--ops-board--featured").AssertStatus(403)
	cpPref := decodePref(t, admin.Get("/admin/_table-preferences/page--ops-board--featured").AssertOK())
	if cpPref.Density != tinoschema.TableDensityCompact {
		t.Fatalf("expected compact default on custom page table, got %+v", cpPref)
	}

	// DELETE resets and is idempotent
	admin.Delete("/admin/_table-preferences/products").AssertStatus(204)
	admin.Delete("/admin/_table-preferences/products").AssertStatus(204)
	afterReset := decodePref(t, admin.Get("/admin/_table-preferences/products").AssertOK())
	if afterReset.Density != tinoschema.TableDensityDefault {
		t.Fatalf("expected reset to default, got %+v", afterReset)
	}

	// Rate limit: 30 PUTs/min/user then 429
	okBody := map[string]any{
		"column_order":   []string{"name", "sku", "price", "visible"},
		"hidden_columns": []string{"sku"},
		"density":        "default",
	}
	for range 30 {
		staff.PutJSON("/admin/_table-preferences/products", okBody).AssertOK()
	}
	limited := staff.PutJSON("/admin/_table-preferences/products", okBody).AssertStatus(429)
	if limited.Header.Get("Retry-After") == "" {
		t.Fatalf("expected Retry-After header on 429")
	}
}
