package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/webtest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestSavedViewsBootCheckRejectsInvalidDeclarations(t *testing.T) {
	allow := func(context.Context, *User) error { return auth.Allow(true) }
	deny := func(context.Context, *User) error { return auth.Allow(false) }

	makeCatRes := func(slug string, tableFn func(*Category) *tinoleaf.Table) *tinoleaf.Resource[Category, User] {
		return &tinoleaf.Resource[Category, User]{
			Slug:        slug,
			Label:       "danh mục",
			PluralLabel: "Danh mục",
			Icon:        tinoschema.IconTag,
			Table:       tableFn,
			Infolist: func(c *Category) *tinoleaf.Infolist {
				return tinoleaf.NewInfolist().Section(
					tinoleaf.NewInfolistSection("Chi tiết").Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên")),
				)
			},
			Query:      func(_ context.Context, _ *User) *model.Builder[Category] { return model.Query[Category]() },
			CanViewAny: allow,
			CanView:    func(*Category) auth.Ability[User] { return allow },
			CanCreate:  deny,
			CanUpdate:  func(*Category) auth.Ability[User] { return deny },
			CanDelete:  func(*Category) auth.Ability[User] { return deny },
		}
	}

	cases := []struct {
		name    string
		panel   *tinoleaf.Panel[User]
		wantSub string
	}{
		{
			name: "table SavedViews without panel SavedViews",
			panel: tinoleaf.NewPanel[User]("admin").
				Access(allow).
				Resource(makeCatRes("cats", func(c *Category) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&c.Name)).
						SavedViews()
				})),
			wantSub: "enables .SavedViews(), but the panel did not enable",
		},
		{
			name: "more than 12 tabs",
			panel: tinoleaf.NewPanel[User]("admin").
				Access(allow).
				Resource(makeCatRes("cats", func(c *Category) *tinoleaf.Table {
					tbl := tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name))
					for i := 1; i <= 13; i++ {
						slug := "tab-" + string(rune('a'+i-1))
						tbl.Tab(
							tinoleaf.NewTableTab[Category, User](slug, slug).
								Query(func(q *model.Builder[Category], _ *User) *model.Builder[Category] { return q }),
						)
					}
					return tbl
				})),
			wantSub: "at most 12 tabs are allowed per table",
		},
		{
			name: "duplicate tab slug",
			panel: tinoleaf.NewPanel[User]("admin").
				Access(allow).
				Resource(makeCatRes("cats", func(c *Category) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&c.Name)).
						Tab(tinoleaf.NewAllTableTab[Category, User]("Tất cả")).
						Tab(tinoleaf.NewAllTableTab[Category, User]("Mọi dòng"))
				})),
			wantSub: "two tabs use the slug `all`",
		},
		{
			name: "invalid tab slug",
			panel: tinoleaf.NewPanel[User]("admin").
				Access(allow).
				Resource(makeCatRes("cats", func(c *Category) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&c.Name)).
						Tab(
							tinoleaf.NewTableTab[Category, User]("Bad_Slug", "Lỗi").
								Query(func(q *model.Builder[Category], _ *User) *model.Builder[Category] { return q }),
						)
				})),
			wantSub: "tab slug `Bad_Slug` must use lowercase letters, digits, and `-`",
		},
		{
			name: "non-all tab missing Query",
			panel: tinoleaf.NewPanel[User]("admin").
				Access(allow).
				Resource(makeCatRes("cats", func(c *Category) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&c.Name)).
						Tab(tinoleaf.NewTableTab[Category, User]("pending", "Chờ xử lý"))
				})),
			wantSub: "tab `pending` needs .Query(",
		},
		{
			name: "all tab with Query",
			panel: tinoleaf.NewPanel[User]("admin").
				Access(allow).
				Resource(makeCatRes("cats", func(c *Category) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&c.Name)).
						Tab(
							tinoleaf.NewAllTableTab[Category, User]("Tất cả").
								Query(func(q *model.Builder[Category], _ *User) *model.Builder[Category] { return q }),
						)
				})),
			wantSub: "is marked as `all` and must not also declare .Query(..)",
		},
		{
			name: "unknown default_tab",
			panel: tinoleaf.NewPanel[User]("admin").
				Access(allow).
				Resource(makeCatRes("cats", func(c *Category) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&c.Name)).
						Tab(tinoleaf.NewAllTableTab[Category, User]("Tất cả")).
						DefaultTab("missing")
				})),
			wantSub: "default_tab `missing` does not match any declared tab",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := bootError(tc.panel)
			if err == nil || !strings.Contains(err.Error(), tc.wantSub) {
				t.Fatalf("expected boot error containing %q, got %v", tc.wantSub, err)
			}
		})
	}

	// CustomPage PageTable rejects shortcuts.
	catRes := makeCatRes("cats", func(c *Category) *tinoleaf.Table {
		return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name))
	})
	badPage := tinoleaf.NewCustomPage[User]("ops", "Vận hành").
		CanAccess(allow).
		Table(tinoleaf.NewPageTable[Category, User]("t1", "Bảng", catRes).Table(func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name)).
				Tab(tinoleaf.NewAllTableTab[Category, User]("Tất cả"))
		}))
	if err := bootError(tinoleaf.NewPanel[User]("admin").Access(allow).Resource(catRes).CustomPage(badPage)); err == nil ||
		!strings.Contains(err.Error(), "only supported on top-level resource list tables") {
		t.Fatalf("expected PageTable shortcut error, got %v", err)
	}

	// RelationManager inheriting a child resource table strips shortcuts cleanly, while explicit .Table(..).SavedViews() fails.
	childProds := &tinoleaf.Resource[Product, User]{
		Slug:        "products",
		Label:       "sản phẩm",
		PluralLabel: "Sản phẩm",
		Icon:        tinoschema.IconCube,
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				SavedViews().
				Tab(tinoleaf.NewAllTableTab[Product, User]("Tất cả").Badge()).
				Column(tinoleaf.NewTextColumn(&p.Name))
		},
		Query:      func(_ context.Context, _ *User) *model.Builder[Product] { return model.Query[Product]() },
		CanViewAny: allow,
		CanView:    func(*Product) auth.Ability[User] { return allow },
		CanCreate:  deny,
		CanUpdate:  func(*Product) auth.Ability[User] { return deny },
		CanDelete:  func(*Product) auth.Ability[User] { return deny },
	}
	parentCats := makeCatRes("cats", func(c *Category) *tinoleaf.Table {
		return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name))
	})
	parentCats.Relations = []tinoleaf.RelationOf[Category, User]{
		tinoleaf.NewHasMany[Category, Product, User]("products", childProds, func(p *Product) any { return &p.CategoryID }),
	}
	okPanel := tinoleaf.NewPanel[User]("admin").
		Access(allow).
		SavedViews(tinoleaf.NewSavedViews[User]()).
		Resource(parentCats).
		Resource(childProds)
	if err := bootError(okPanel); err != nil {
		t.Fatalf("inherited RelationManager should strip shortcuts cleanly, got: %v", err)
	}

	badRelCats := makeCatRes("cats", func(c *Category) *tinoleaf.Table {
		return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name))
	})
	badRelCats.Relations = []tinoleaf.RelationOf[Category, User]{
		tinoleaf.NewHasMany[Category, Product, User]("products", childProds, func(p *Product) any { return &p.CategoryID }).
			Table(func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Name)).SavedViews()
			}),
	}
	if err := bootError(tinoleaf.NewPanel[User]("admin").
		Access(allow).
		SavedViews(tinoleaf.NewSavedViews[User]()).
		Resource(badRelCats).
		Resource(childProds)); err == nil || !strings.Contains(err.Error(), "only supported on top-level resource list tables") {
		t.Fatalf("expected explicit RelationManager shortcut error, got: %v", err)
	}
}

type savedViewsFixture struct {
	c                                     *laraveltest.Client
	adminU, staffAU, staffBU, viewerU     *User
	admin, staffA, staffB, viewer, custom *laraveltest.Client
}

func newSavedViewsFixture(t *testing.T, withCanShare bool) savedViewsFixture {
	t.Helper()
	allowPanel := func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
	allowNonViewer := func(_ context.Context, u *User) error {
		return auth.Allow(!strings.HasPrefix(u.Email, "viewer@"))
	}
	deny := func(context.Context, *User) error { return auth.Allow(false) }

	orders := &tinoleaf.Resource[AdvOrder, User]{
		Slug:        "orders",
		Icon:        tinoschema.IconClipboard,
		Label:       "đơn hàng",
		PluralLabel: "Đơn hàng",
		SoftDelete:  func(o *AdvOrder) **time.Time { return &o.DeletedAt },
		Table: func(o *AdvOrder) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Customizable().
				SavedViews().
				Tab(tinoleaf.NewAllTableTab[AdvOrder, User]("Tất cả").Badge()).
				Tab(
					tinoleaf.NewTableTab[AdvOrder, User]("pending", "Chờ xử lý").
						Query(func(q *model.Builder[AdvOrder], _ *User) *model.Builder[AdvOrder] {
							return q.Where("adv_orders.status", "=", "new")
						}).
						Badge().
						BadgeColor(tinoschema.ColorWarning),
				).
				Tab(
					tinoleaf.NewTableTab[AdvOrder, User]("paid", "Đã thanh toán").
						Query(func(q *model.Builder[AdvOrder], _ *User) *model.Builder[AdvOrder] {
							return q.Where("adv_orders.status", "=", "paid")
						}),
				).
				Tab(
					tinoleaf.NewTableTab[AdvOrder, User]("closed", "Đã đóng").
						Query(func(q *model.Builder[AdvOrder], _ *User) *model.Builder[AdvOrder] {
							return q.Where("adv_orders.status", "=", "paid").OrWhere("adv_orders.status", "=", "cancelled")
						}),
				).
				Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã").Searchable().Sortable()).
				Column(tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng").Sortable()).
				Column(
					tinoleaf.NewBadgeColumn(&o.Status).
						Label("Trạng thái").
						Option("new", "Chờ xử lý", tinoschema.ColorWarning).
						Option("paid", "Đã thanh toán", tinoschema.ColorSuccess).
						Option("cancelled", "Đã huỷ", tinoschema.ColorNeutral),
				).
				Column(tinoleaf.NewTextColumn(&o.Note).Label("Ghi chú")).
				DefaultHidden("note").
				Filter(
					tinoleaf.NewSelectFilter(&o.Status).
						Label("Trạng thái").
						Option("new", "Chờ xử lý").
						Option("paid", "Đã thanh toán").
						Option("cancelled", "Đã huỷ"),
				).
				Filter(tinoleaf.NewDateRangeFilter(&o.PlacedAt).Label("Ngày đặt")).
				AdvancedFilters().
				ExportCSV(tinoleaf.NewCSVExport[User]().Filename("orders.csv").CanExport(allowNonViewer))
		},
		Query: func(_ context.Context, u *User) *model.Builder[AdvOrder] {
			switch {
			case strings.HasPrefix(u.Email, "staff-a@"):
				return model.Query[AdvOrder]().Where("adv_orders.branch", "=", "HCM")
			case strings.HasPrefix(u.Email, "staff-b@"):
				return model.Query[AdvOrder]().Where("adv_orders.branch", "=", "HN")
			default:
				return model.Query[AdvOrder]()
			}
		},
		CanViewAny: allowNonViewer,
		CanView:    func(*AdvOrder) auth.Ability[User] { return allowNonViewer },
		CanCreate:  deny,
		CanUpdate:  func(*AdvOrder) auth.Ability[User] { return deny },
		CanDelete:  func(*AdvOrder) auth.Ability[User] { return deny },
	}

	svCfg := tinoleaf.NewSavedViews[User]()
	if withCanShare {
		svCfg.CanShare(func(_ context.Context, u *User) error {
			return auth.Allow(strings.HasPrefix(u.Email, "admin@"))
		})
	}

	panel := tinoleaf.NewPanel[User]("admin").
		Access(allowPanel).
		TablePreferences().
		SavedViews(svCfg).
		Resource(orders).
		Resource(plainCategoryResource())

	c := newApp(t, panel)
	adminU := makeUser(t, c, "admin@example.vn", true, false)
	staffAU := makeUser(t, c, "staff-a@example.vn", true, false)
	staffBU := makeUser(t, c, "staff-b@example.vn", true, false)
	viewerU := makeUser(t, c, "viewer@example.vn", true, false)
	customerU := makeUser(t, c, "customer@example.vn", false, false)

	return savedViewsFixture{
		c:       c,
		adminU:  adminU,
		staffAU: staffAU,
		staffBU: staffBU,
		viewerU: viewerU,
		admin:   c.ActingAs(adminU),
		staffA:  c.ActingAs(staffAU),
		staffB:  c.ActingAs(staffBU),
		viewer:  c.ActingAs(viewerU),
		custom:  c.ActingAs(customerU),
	}
}

func decodeSavedViewItem(t *testing.T, res *webtest.Response) tinoschema.SavedViewItem {
	t.Helper()
	assertSchema(t, "SavedViewItem", res.Body)
	var item tinoschema.SavedViewItem
	if err := json.Unmarshal([]byte(res.Body), &item); err != nil {
		t.Fatalf("decode SavedViewItem: %v\nbody: %s", err, res.Body)
	}
	return item
}

func decodeSavedViewsList(t *testing.T, res *webtest.Response) tinoschema.SavedViewsListResponse {
	t.Helper()
	assertSchema(t, "SavedViewsListResponse", res.Body)
	var list tinoschema.SavedViewsListResponse
	if err := json.Unmarshal([]byte(res.Body), &list); err != nil {
		t.Fatalf("decode SavedViewsListResponse: %v\nbody: %s", err, res.Body)
	}
	return list
}

func decodeTabCounts(t *testing.T, res *webtest.Response) tinoschema.TabCountsResponse {
	t.Helper()
	assertSchema(t, "TabCountsResponse", res.Body)
	var counts tinoschema.TabCountsResponse
	if err := json.Unmarshal([]byte(res.Body), &counts); err != nil {
		t.Fatalf("decode TabCountsResponse: %v\nbody: %s", err, res.Body)
	}
	return counts
}

func svOrderCodes(t *testing.T, client *laraveltest.Client, query string) []string {
	t.Helper()
	res := client.Get("/admin/_rows/orders" + query).AssertOK()
	assertSchema(t, "Rows", res.Body)
	var page rowsPage
	if err := json.Unmarshal([]byte(res.Body), &page, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	out := make([]string, 0, len(page.Data))
	for _, row := range page.Data {
		var code string
		if err := json.Unmarshal(row.Values["code"].Raw(), &code); err != nil {
			t.Fatal(err)
		}
		out = append(out, code)
	}
	return out
}

func TestSavedViewsCanShareDefaultsToFalseEvenForAdmins(t *testing.T) {
	f := newSavedViewsFixture(t, false)

	schemaRes := f.admin.Get("/admin/_schema?page=orders").AssertOK()
	assertSchema(t, "Page", schemaRes.Body)
	schemaRes.AssertJSONPath("table.saved_views.can_share", false)

	// Default deny: even admin gets 403 BEFORE 422 when posting is_shared: true with an empty name!
	f.admin.PostJSON("/admin/_views/orders", map[string]any{
		"name":      "",
		"is_shared": true,
		"state":     map[string]any{},
	}).AssertStatus(403)
}

func TestTabCountsAndTabFilteringRespectUserScopeAndExcludeTrash(t *testing.T) {
	f := newSavedViewsFixture(t, true)
	ctx := f.c.Context()
	now := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)

	seed := func(code, branch, status string, total int64, deleted bool) {
		var delAt *time.Time
		if deleted {
			delAt = &now
		}
		rec := AdvOrder{
			Code:      code,
			Branch:    branch,
			Status:    status,
			Total:     &total,
			PlacedAt:  now,
			DeletedAt: delAt,
		}
		if err := model.Create(ctx, &rec); err != nil {
			t.Fatal(err)
		}
	}

	seed("A-NEW-1", "HCM", "new", 120_000, false)
	seed("A-NEW-2", "HCM", "new", 220_000, false)
	seed("A-NEW-TRASH", "HCM", "new", 300_000, true)
	seed("A-PAID-1", "HCM", "paid", 400_000, false)
	seed("B-NEW-1", "HN", "new", 150_000, false)
	seed("B-PAID-1", "HN", "paid", 250_000, false)
	seed("B-CANCEL-1", "HN", "cancelled", 90_000, false)

	// 401 -> 403 panel -> 404 unknown/no-badge -> 403 !CanViewAny
	f.c.Get("/admin/_tab-counts/orders").AssertStatus(401)
	f.custom.Get("/admin/_tab-counts/orders").AssertStatus(403)
	f.admin.Get("/admin/_tab-counts/unknown").AssertStatus(404)
	f.admin.Get("/admin/_tab-counts/categories").AssertStatus(404)
	f.viewer.Get("/admin/_tab-counts/orders").AssertStatus(403)

	// Branch A staff sees ONLY HCM live counts (3 total, 2 pending; paid has badge=false so omitted)
	aCounts := decodeTabCounts(t, f.staffA.Get("/admin/_tab-counts/orders").AssertOK())
	if len(aCounts.Counts) != 2 || aCounts.Counts["all"] != 3 || aCounts.Counts["pending"] != 2 {
		t.Fatalf("unexpected staffA tab counts: %+v", aCounts.Counts)
	}

	// Branch B staff sees ONLY HN live counts (3 total, 1 pending)
	bCounts := decodeTabCounts(t, f.staffB.Get("/admin/_tab-counts/orders").AssertOK())
	if len(bCounts.Counts) != 2 || bCounts.Counts["all"] != 3 || bCounts.Counts["pending"] != 1 {
		t.Fatalf("unexpected staffB tab counts: %+v", bCounts.Counts)
	}

	// Admin sees combined live counts (6 total, 3 pending)
	allCounts := decodeTabCounts(t, f.admin.Get("/admin/_tab-counts/orders").AssertOK())
	if len(allCounts.Counts) != 2 || allCounts.Counts["all"] != 6 || allCounts.Counts["pending"] != 3 {
		t.Fatalf("unexpected admin tab counts: %+v", allCounts.Counts)
	}

	// ?tab=pending narrows _rows within Query(user)
	gotCodes := svOrderCodes(t, f.staffA, "?tab=pending&sort=code&dir=asc")
	if !slices.Equal(gotCodes, []string{"A-NEW-1", "A-NEW-2"}) {
		t.Fatalf("unexpected staffA pending codes: %v", gotCodes)
	}

	// An OrWhere inside a tab stays in parentheses: no other branch, no trashed rows
	closedCodes := svOrderCodes(t, f.staffA, "?tab=closed&sort=code&dir=asc")
	if !slices.Equal(closedCodes, []string{"A-PAID-1"}) {
		t.Fatalf("tab with OrWhere escaped the user scope: %v", closedCodes)
	}

	// ?tab=paid narrows _export within Query(user)
	csvBody := f.staffA.Get("/admin/_export/orders?tab=paid").AssertOK().Body
	if !strings.Contains(csvBody, "A-PAID-1") || strings.Contains(csvBody, "B-PAID-1") || strings.Contains(csvBody, "A-NEW-1") {
		t.Fatalf("unexpected CSV export for tab=paid: %s", csvBody)
	}

	// Unknown ?tab=bogus -> 422 on tab
	badTab := f.staffA.Get("/admin/_rows/orders?tab=bogus").AssertStatus(422)
	assertSchema(t, "ValidationError", badTab.Body)
	if !strings.Contains(badTab.Body, `"tab"`) {
		t.Fatalf("expected error on tab field: %s", badTab.Body)
	}
}

func TestSavedViewsPersonalIsolation403Before422AndViewerRowScoping(t *testing.T) {
	f := newSavedViewsFixture(t, true)
	ctx := f.c.Context()
	now := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)

	for _, row := range []struct {
		code, branch string
		total        int64
	}{
		{"A-90K", "HCM", 90_000},
		{"A-250K", "HCM", 250_000},
		{"B-80K", "HN", 80_000},
		{"B-180K", "HN", 180_000},
		{"B-500K", "HN", 500_000},
	} {
		tot := row.total
		rec := AdvOrder{Code: row.code, Branch: row.branch, Status: "new", Total: &tot, PlacedAt: now}
		if err := model.Create(ctx, &rec); err != nil {
			t.Fatal(err)
		}
	}

	// Status order: 401 -> 403 panel -> 404 disabled/unknown -> 403 !CanViewAny
	f.c.Get("/admin/_views/orders").AssertStatus(401)
	f.custom.Get("/admin/_views/orders").AssertStatus(403)
	f.admin.Get("/admin/_views/categories").AssertStatus(404)
	f.viewer.Get("/admin/_views/orders").AssertStatus(403)
	f.viewer.PostJSON("/admin/_views/orders", map[string]any{"bad": 1}).AssertStatus(403)

	f.admin.Get("/admin/_schema?page=orders").AssertOK().AssertJSONPath("table.saved_views.can_share", true)
	f.staffA.Get("/admin/_schema?page=orders").AssertOK().AssertJSONPath("table.saved_views.can_share", false)

	// 1. Staff A creates a personal shortcut (201). Neither Staff B nor Admin can see, PATCH, or DELETE it (404!).
	personalRes := f.staffA.PostJSON("/admin/_views/orders", map[string]any{
		"name":      "  Đơn riêng chi nhánh A  ",
		"is_shared": false,
		"state": map[string]any{
			"tab":            "pending",
			"q":              "A-",
			"sort":           "total",
			"dir":            "desc",
			"column_order":   []string{"code", "status", "total", "note"},
			"hidden_columns": []string{"note"},
		},
	}).AssertStatus(201)
	personal := decodeSavedViewItem(t, personalRes)
	if personal.Name != "Đơn riêng chi nhánh A" || personal.IsShared || !personal.CanManage {
		t.Fatalf("unexpected personal view: %+v", personal)
	}

	if items := decodeSavedViewsList(t, f.staffB.Get("/admin/_views/orders").AssertOK()).Items; len(items) != 0 {
		t.Fatalf("staffB saw staffA personal shortcut: %+v", items)
	}
	if items := decodeSavedViewsList(t, f.admin.Get("/admin/_views/orders").AssertOK()).Items; len(items) != 0 {
		t.Fatalf("admin saw staffA personal shortcut: %+v", items)
	}
	for _, other := range []*laraveltest.Client{f.staffB, f.admin} {
		other.PatchJSON("/admin/_views/orders/"+personal.ID, map[string]any{"name": "Hack"}).AssertStatus(404)
		other.Delete("/admin/_views/orders/" + personal.ID).AssertStatus(404)
	}

	// 2. Staff A (can_share == false) gets 403 BEFORE 422 when posting is_shared: true (even with invalid name: "")
	//    or promoting their own personal view to is_shared: true!
	f.staffA.PostJSON("/admin/_views/orders", map[string]any{
		"name":      "",
		"is_shared": true,
		"state":     "invalid",
	}).AssertStatus(403)
	f.staffA.PatchJSON("/admin/_views/orders/"+personal.ID, map[string]any{
		"name":      "",
		"is_shared": true,
	}).AssertStatus(403)

	// 3. Admin creates a team-shared shortcut filtering total >= 100_000.
	sharedRes := f.admin.PostJSON("/admin/_views/orders", map[string]any{
		"name":      "Đơn từ 100k",
		"is_shared": true,
		"state": map[string]any{
			"tab": "all",
			"rules": map[string]any{
				"match": "all",
				"rules": []map[string]any{
					{"field": "total", "op": "gte", "value": 100_000},
				},
			},
			"sort": "total",
			"dir":  "asc",
		},
	}).AssertStatus(201)
	shared := decodeSavedViewItem(t, sharedRes)
	if !shared.IsShared || !shared.CanManage {
		t.Fatalf("unexpected admin shared view: %+v", shared)
	}

	// Staff A sees shared shortcut first, then personal shortcut (is_shared DESC, position ASC, id ASC).
	aList := decodeSavedViewsList(t, f.staffA.Get("/admin/_views/orders").AssertOK()).Items
	if len(aList) != 2 || aList[0].ID != shared.ID || aList[0].CanManage || aList[1].ID != personal.ID || !aList[1].CanManage {
		t.Fatalf("unexpected staffA views list: %+v", aList)
	}

	// Staff B sees shared shortcut with can_manage: false, gets 403 BEFORE 422 on PATCH/DELETE,
	// and when applying shared.State to _rows ONLY sees HN branch orders >= 100k!
	bList := decodeSavedViewsList(t, f.staffB.Get("/admin/_views/orders").AssertOK()).Items
	if len(bList) != 1 || bList[0].ID != shared.ID || bList[0].CanManage {
		t.Fatalf("unexpected staffB views list: %+v", bList)
	}
	f.staffB.PatchJSON("/admin/_views/orders/"+shared.ID, map[string]any{"name": ""}).AssertStatus(403)
	f.staffB.Delete("/admin/_views/orders/" + shared.ID).AssertStatus(403)

	rulesBytes, err := json.Marshal(bList[0].State.Rules)
	if err != nil {
		t.Fatal(err)
	}
	bCodes := svOrderCodes(t, f.staffB, "?tab=all&sort=total&dir=asc&rules="+url.QueryEscape(string(rulesBytes)))
	if !slices.Equal(bCodes, []string{"B-180K", "B-500K"}) {
		t.Fatalf("viewer row scoping violated! staffB got %v, want [B-180K B-500K]", bCodes)
	}

	// Staff A renames and deletes their own personal shortcut.
	renamed := decodeSavedViewItem(t, f.staffA.PatchJSON("/admin/_views/orders/"+personal.ID, map[string]any{
		"name": "Đơn gấp chi nhánh A",
	}).AssertOK())
	if renamed.Name != "Đơn gấp chi nhánh A" {
		t.Fatalf("expected renamed view, got %+v", renamed)
	}
	f.staffA.Delete("/admin/_views/orders/" + personal.ID).AssertNoContent()
	f.staffA.Get("/admin/_views/orders")
	if items := decodeSavedViewsList(t, f.staffA.Get("/admin/_views/orders").AssertOK()).Items; len(items) != 1 || items[0].ID != shared.ID {
		t.Fatalf("personal view not deleted: %+v", items)
	}
}

func TestSavedViewsRejectInvalidStateOversizedBodyDriftAndRateLimit(t *testing.T) {
	f := newSavedViewsFixture(t, true)

	badCases := []struct {
		label   string
		payload map[string]any
	}{
		{"empty name", map[string]any{"name": "   ", "is_shared": false, "state": map[string]any{}}},
		{"name > 60 chars", map[string]any{"name": strings.Repeat("a", 61), "is_shared": false, "state": map[string]any{}}},
		{"undeclared tab", map[string]any{"name": "X", "is_shared": false, "state": map[string]any{"tab": "bogus"}}},
		{"q > 100 chars", map[string]any{"name": "X", "is_shared": false, "state": map[string]any{"q": strings.Repeat("a", 101)}}},
		{"undeclared filter", map[string]any{"name": "X", "is_shared": false, "state": map[string]any{"filters": map[string]any{"branch": "HCM"}}}},
		{"invalid static filter choice", map[string]any{"name": "X", "is_shared": false, "state": map[string]any{"filters": map[string]any{"status": "hacked"}}}},
		{
			"undeclared sensitive rule field",
			map[string]any{
				"name":      "X",
				"is_shared": false,
				"state": map[string]any{
					"rules": map[string]any{
						"match": "all",
						"rules": []map[string]any{{"field": "internal_secret", "op": "contains", "value": "x"}},
					},
				},
			},
		},
		{"non-sortable column", map[string]any{"name": "X", "is_shared": false, "state": map[string]any{"sort": "note"}}},
		{"undeclared column_order", map[string]any{"name": "X", "is_shared": false, "state": map[string]any{"column_order": []string{"internal_secret"}}}},
		{"hiding locked column", map[string]any{"name": "X", "is_shared": false, "state": map[string]any{"hidden_columns": []string{"code"}}}},
		{"unknown body property", map[string]any{"name": "X", "is_shared": false, "state": map[string]any{}, "owner_id": "999"}},
		{"oversized body > 16 KB", map[string]any{"name": "X", "is_shared": false, "state": map[string]any{"q": strings.Repeat("x", 17_000)}}},
	}

	for _, tc := range badCases {
		res := f.admin.PostJSON("/admin/_views/orders", tc.payload).AssertStatus(422)
		assertSchema(t, "ValidationError", res.Body)
	}

	// Deploy drift sanitization: stale tab/filter/column stored in DB is cleaned on GET without error.
	created := decodeSavedViewItem(t, f.staffA.PostJSON("/admin/_views/orders", map[string]any{
		"name":      "Góc nhìn cũ",
		"is_shared": false,
		"state":     map[string]any{"tab": "pending"},
	}).AssertStatus(201))
	if _, err := db.Table(tinoleaf.SavedViewsTable).
		Where("id", "=", created.ID).
		Update(f.c.Context(), db.Values{
			"state": `{"tab":"removed-tab","filters":{"removed":"1","status":"new"},"sort":"removed_col","dir":"desc","column_order":["removed_col","code"],"hidden_columns":["code","note"]}`,
		}); err != nil {
		t.Fatal(err)
	}
	drifted := decodeSavedViewsList(t, f.staffA.Get("/admin/_views/orders").AssertOK()).Items
	if len(drifted) != 1 || drifted[0].State.Tab != "" || drifted[0].State.Sort != "" ||
		len(drifted[0].State.Filters) != 1 || drifted[0].State.Filters["status"] != "new" ||
		!slices.Equal(drifted[0].State.ColumnOrder, []string{"code"}) ||
		!slices.Equal(drifted[0].State.HiddenColumns, []string{"note"}) {
		t.Fatalf("unexpected drifted state sanitization: %+v", drifted)
	}

	// Rate limit on POST/PATCH _views (20/min/user): staffB hits 429 on 21st attempt.
	for i := range 20 {
		f.staffB.PostJSON("/admin/_views/orders", map[string]any{
			"name":  "View",
			"state": map[string]any{"tab": "bogus"},
		}).AssertStatus(422)
		_ = i
	}
	f.staffB.PostJSON("/admin/_views/orders", map[string]any{
		"name":  "View",
		"state": map[string]any{},
	}).AssertStatus(429)
}
