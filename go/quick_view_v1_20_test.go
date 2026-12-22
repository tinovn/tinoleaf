package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func qvAllow(context.Context, *User) error { return auth.Allow(true) }
func qvDeny(context.Context, *User) error  { return auth.Allow(false) }

func TestQuickViewBootCheckRejectsMissingInfolist(t *testing.T) {
	broken := &tinoleaf.Resource[Category, User]{
		Slug:        "broken-quick",
		Icon:        tinoschema.IconTag,
		Label:       "lỗi",
		PluralLabel: "Lỗi",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).QuickView()
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: qvAllow,
		CanView:    func(*Category) auth.Ability[User] { return qvAllow },
		CanCreate:  qvDeny,
		CanUpdate:  func(*Category) auth.Ability[User] { return qvDeny },
		CanDelete:  func(*Category) auth.Ability[User] { return qvDeny },
	}
	err := bootError(tinoleaf.NewPanel[User]("admin").
		Path("/admin").
		Brand("Shop").
		Access(qvAllow).
		Resource(broken))
	if err == nil || !strings.Contains(err.Error(), "Resource `broken-quick` enables Table::quick_view() but declares no infolist()") {
		t.Fatalf("expected missing-infolist error for QuickView, got %v", err)
	}
}

func TestQuickViewBackwardsCompatSchemaRowsPermissionsAndMasking(t *testing.T) {
	var actionCanRunCalls atomic.Int32

	// 1. Plain resource without QuickView(): zero v1.20 quick-view fields emitted.
	plainCats := &tinoleaf.Resource[Category, User]{
		Slug:        "plain-categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
		},
		Infolist: func(c *Category) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
		},
		HeaderActions: []tinoleaf.RecordAction[Category, User]{
			tinoleaf.NewAction[Category, User]("noop", "Không làm gì").
				CanRun(func(*Category) auth.Ability[User] {
					return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
				}).
				Handle(func(tinoleaf.ActionContext[User], *Category) (tinoleaf.ActionOutcome, error) {
					return tinoleaf.ActionSuccess("Xong."), nil
				}),
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: qvAllow,
		CanView:    func(*Category) auth.Ability[User] { return qvAllow },
		CanCreate:  qvDeny,
		CanUpdate:  func(*Category) auth.Ability[User] { return qvDeny },
		CanDelete:  func(*Category) auth.Ability[User] { return qvDeny },
	}

	// 2. QuickView resource WITHOUT ViewAction, with masked PII column (`sku` -> phone),
	//    scoped `Query`, `CanView` gating hidden records, `ConflictCheck`, and header actions.
	quickProducts := &tinoleaf.Resource[Product, User]{
		Slug:          "quick-products",
		Icon:          tinoschema.IconCube,
		Label:         "sản phẩm",
		PluralLabel:   "Sản phẩm",
		ConflictCheck: true,
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Sortable()).
				Column(tinoleaf.NewTextColumn(&p.SKU).Label("Điện thoại").Mono().MaskVNPhone()).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá")).
				QuickView().
				EditAction().
				DeleteAction()
		},
		Infolist: func(p *Product) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().
				Columns(2).
				Section(
					tinoleaf.NewInfolistSection("Thông tin").
						Entry(tinoleaf.NewTextEntry(&p.Name).Label("Tên")).
						Entry(tinoleaf.NewTextEntry(&p.SKU).Label("Điện thoại").Mono().Copyable()).
						Entry(tinoleaf.NewMoneyEntry(&p.Price).Label("Giá")),
				)
		},
		HeaderActions: []tinoleaf.RecordAction[Product, User]{
			tinoleaf.NewAction[Product, User]("promote", "Nâng hạng Thân thiết").
				Icon(tinoschema.IconCrown).
				Color(tinoschema.ColorSuccess).
				CanRun(func(*Product) auth.Ability[User] {
					return func(_ context.Context, u *User) error {
						actionCanRunCalls.Add(1)
						return auth.Allow(u.IsAdmin)
					}
				}).
				Handle(func(ctx tinoleaf.ActionContext[User], p *Product) (tinoleaf.ActionOutcome, error) {
					if err := model.Update(ctx, p, db.Values{"price": p.Price + 50000}); err != nil {
						return tinoleaf.ActionOutcome{}, err
					}
					return tinoleaf.ActionSuccess("Đã nâng hạng."), nil
				}),
			tinoleaf.NewAction[Product, User]("open-orders", "Xem đơn hàng").
				Icon(tinoschema.IconClipboard).
				CanRun(func(*Product) auth.Ability[User] {
					return func(_ context.Context, u *User) error {
						return auth.Allow(u.IsAdmin || u.Email == "viewer@example.vn")
					}
				}).
				URL(func(p *Product) string { return fmt.Sprintf("/admin/orders?q=%d", p.ID) }),
			tinoleaf.NewAction[Product, User]("bad-link", "Link lỗi").
				CanRun(func(*Product) auth.Ability[User] {
					return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
				}).
				URL(func(*Product) string { return "https://evil.example/steal" }),
		},
		Query: func(_ context.Context, u *User) *model.Builder[Product] {
			if u.Email == "staff@example.vn" {
				// Staff only sees products with price >= 200000.
				return model.Query[Product]().Where("price", ">=", int64(200000))
			}
			return model.Query[Product]()
		},
		CanViewAny: func(_ context.Context, u *User) error {
			return auth.Allow(u.IsAdmin || u.Email == "viewer@example.vn" || u.Email == "staff@example.vn" || u.Email == "listonly@example.vn")
		},
		CanView: func(p *Product) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				switch {
				case u.IsAdmin || u.Email == "staff@example.vn":
					return auth.Allow(true)
				case u.Email == "viewer@example.vn":
					return auth.Allow(p.Visible)
				default:
					return auth.Allow(false)
				}
			}
		},
		CanCreate: func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanUpdate: func(*Product) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*Product) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
	}

	// 3. Soft-delete resource with QuickView() + child RelationManager inheriting a QuickView() child.
	quickSlices := &tinoleaf.Resource[Slice, User]{
		Slug:        "slices",
		Icon:        tinoschema.IconCube,
		Label:       "miếng",
		PluralLabel: "Miếng",
		Table: func(s *Slice) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&s.Label).Label("Miếng")).QuickView()
		},
		Infolist: func(s *Slice) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&s.Label).Label("Miếng"))
		},
		Query:      func(context.Context, *User) *model.Builder[Slice] { return model.Query[Slice]() },
		CanViewAny: qvAllow,
		CanView:    func(*Slice) auth.Ability[User] { return qvAllow },
		CanCreate:  qvDeny,
		CanUpdate:  func(*Slice) auth.Ability[User] { return qvDeny },
		CanDelete:  func(*Slice) auth.Ability[User] { return qvDeny },
	}
	quickCakes := &tinoleaf.Resource[Cake, User]{
		Slug:        "cakes",
		Icon:        tinoschema.IconCube,
		Label:       "bánh",
		PluralLabel: "Bánh",
		SoftDelete:  func(c *Cake) **time.Time { return &c.DeletedAt },
		Table: func(c *Cake) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Bánh")).
				QuickView().
				DeleteAction().
				RestoreAction().
				ForceDeleteAction()
		},
		Infolist: func(c *Cake) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
		},
		HeaderActions: []tinoleaf.RecordAction[Cake, User]{
			tinoleaf.NewAction[Cake, User]("bake", "Nướng ngay").
				CanRun(func(*Cake) auth.Ability[User] {
					return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
				}).
				Handle(func(tinoleaf.ActionContext[User], *Cake) (tinoleaf.ActionOutcome, error) {
					return tinoleaf.ActionSuccess("Đã nướng."), nil
				}),
		},
		Relations: []tinoleaf.RelationOf[Cake, User]{
			tinoleaf.NewHasMany[Cake, Slice, User]("slices", quickSlices, func(s *Slice) any { return &s.CakeID }).
				Title("Miếng bánh"),
		},
		Query: func(_ context.Context, u *User) *model.Builder[Cake] {
			if u.Email == "staff@example.vn" {
				return model.Query[Cake]().WhereEq("owner_id", u.ID)
			}
			return model.Query[Cake]()
		},
		CanViewAny: qvAllow,
		CanView:    func(*Cake) auth.Ability[User] { return qvAllow },
		CanCreate:  qvDeny,
		CanUpdate:  func(*Cake) auth.Ability[User] { return qvDeny },
		CanDelete: func(*Cake) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanRestore: func(*Cake) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanForceDelete: func(*Cake) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
	}

	// 4. Separate panel with masked/hidden FIRST column (`sku` masked with MaskVNID and omitted from Infolist).
	maskedFirst := &tinoleaf.Resource[Product, User]{
		Slug:        "secret-items",
		Icon:        tinoschema.IconShield,
		Label:       "hồ sơ",
		PluralLabel: "Hồ sơ",
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.SKU).Label("Số căn cước").MaskVNID()).
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên")).
				QuickView()
		},
		Infolist: func(p *Product) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&p.Name).Label("Tên"))
		},
		Query:      func(context.Context, *User) *model.Builder[Product] { return model.Query[Product]() },
		CanViewAny: qvAllow,
		CanView:    func(*Product) auth.Ability[User] { return qvAllow },
		CanCreate:  qvDeny,
		CanUpdate:  func(*Product) auth.Ability[User] { return qvDeny },
		CanDelete:  func(*Product) auth.Ability[User] { return qvDeny },
	}

	adminPanel := tinoleaf.NewPanel[User]("admin").
		Path("/admin").
		Brand("Shop").
		Access(func(_ context.Context, u *User) error {
			return auth.Allow(!u.IsLocked && u.Email != "outsider@example.vn")
		}).
		Resource(plainCats).
		Resource(quickProducts).
		Resource(quickCakes).
		Resource(quickSlices).
		CustomPage(
			tinoleaf.NewCustomPage[User]("ops", "Vận hành").
				CanAccess(qvAllow).
				Table(
					tinoleaf.NewPageTable[Product, User]("embedded-products", "Sản phẩm nhúng", quickProducts).
						Table(func(p *Product) *tinoleaf.Table {
							return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên")).QuickView()
						}),
				),
		)

	secretPanel := tinoleaf.NewPanel[User]("secret").
		Path("/secret").
		Brand("Secret").
		Access(qvAllow).
		Resource(maskedFirst)

	c := newApp(t, adminPanel, secretPanel)
	ctx := c.Context()

	adminUser := makeUser(t, c, "admin@example.vn", true, false)
	viewerUser := makeUser(t, c, "viewer@example.vn", false, false)
	staffUser := makeUser(t, c, "staff@example.vn", false, false)
	listOnlyUser := makeUser(t, c, "listonly@example.vn", false, false)
	outsiderUser := makeUser(t, c, "outsider@example.vn", false, false)

	admin := c.ActingAs(adminUser)
	viewer := c.ActingAs(viewerUser)
	staffClient := c.ActingAs(staffUser)
	listOnly := c.ActingAs(listOnlyUser)
	outsider := c.ActingAs(outsiderUser)

	cat := Category{Name: "Bánh ngọt"}
	if err := model.Create(ctx, &cat); err != nil {
		t.Fatal(err)
	}
	visProd := Product{Name: "Lan Nguyễn", SKU: "0901234567", CategoryID: cat.ID, Price: 100000, Visible: true}
	hidProd := Product{Name: "Trần Ẩn", SKU: "0919876543", CategoryID: cat.ID, Price: 100000, Visible: false}
	staffProd := Product{Name: "Khách Của Staff", SKU: "0981112222", CategoryID: cat.ID, Price: 300000, Visible: true}
	secretProd := Product{Name: "Nguyễn Văn A", SKU: "079195001234", CategoryID: cat.ID, Price: 50000, Visible: true}
	for _, p := range []*Product{&visProd, &hidProd, &staffProd, &secretProd} {
		if err := model.Create(ctx, p); err != nil {
			t.Fatal(err)
		}
	}

	// A. Backwards compatibility (without QuickView).
	plainSchema := admin.Get("/admin/_schema?page=plain-categories").AssertOK()
	assertSchema(t, "Page", plainSchema.Body)
	if strings.Contains(plainSchema.Body, `"quick_view"`) || strings.Contains(plainSchema.Body, `"infolist"`) {
		t.Fatalf("plain list schema must omit quick_view and infolist: %s", plainSchema.Body)
	}
	plainRows := admin.Get("/admin/_rows/plain-categories").AssertOK()
	if strings.Contains(plainRows.Body, `"view":true`) {
		t.Fatalf("plain rows must omit _can.view: %s", plainRows.Body)
	}
	plainInfo := admin.Get(fmt.Sprintf("/admin/_infolist/plain-categories/%d", cat.ID)).AssertOK()
	assertSchema(t, "InfolistRecord", plainInfo.Body)
	for _, key := range []string{`"title"`, `"actions"`, `"view":true`} {
		if strings.Contains(plainInfo.Body, key) {
			t.Fatalf("plain _infolist must omit %s: %s", key, plainInfo.Body)
		}
	}

	// B. List schema with QuickView includes table.quick_view=true and page.infolist.
	qvSchema := admin.Get("/admin/_schema?page=quick-products").AssertOK()
	assertSchema(t, "Page", qvSchema.Body)
	var qvPage tinoschema.Page
	if err := json.Unmarshal([]byte(qvSchema.Body), &qvPage); err != nil {
		t.Fatal(err)
	}
	if qvPage.Table == nil || !qvPage.Table.QuickView || qvPage.Infolist == nil || len(qvPage.Infolist.Sections) == 0 {
		t.Fatalf("expected quick_view=true and infolist on list page: %s", qvSchema.Body)
	}

	// C. `_rows` computes `_can.view` without ViewAction and masks PII with zero raw leak.
	viewerRowsRes := viewer.Get("/admin/_rows/quick-products").AssertOK()
	if strings.Contains(viewerRowsRes.Body, "0901234567") || strings.Contains(viewerRowsRes.Body, "0919876543") {
		t.Fatalf("raw phone leaked into _rows: %s", viewerRowsRes.Body)
	}
	var viewerRows tinoschema.Rows
	if err := json.Unmarshal([]byte(viewerRowsRes.Body), &viewerRows); err != nil {
		t.Fatal(err)
	}
	findRow := func(rows []tinoschema.Row, id int64) tinoschema.Row {
		k := strconv.FormatInt(id, 10)
		for _, r := range rows {
			if r.Key == k {
				return r
			}
		}
		t.Fatalf("row %s not found", k)
		return tinoschema.Row{}
	}
	visRow := findRow(viewerRows.Data, visProd.ID)
	hidRow := findRow(viewerRows.Data, hidProd.ID)
	if !visRow.Can.View || hidRow.Can.View {
		t.Fatalf("unexpected _can.view: vis=%v hid=%v", visRow.Can.View, hidRow.Can.View)
	}
	if got := string(visRow.Values["sku"].Raw()); got != `"090***4567"` {
		t.Fatalf("expected masked phone in _rows, got %s", got)
	}

	// list_only user gets _can.view=false on all rows.
	loRowsRes := listOnly.Get("/admin/_rows/quick-products").AssertOK()
	if strings.Contains(loRowsRes.Body, `"view":true`) {
		t.Fatalf("list_only user must not receive _can.view=true: %s", loRowsRes.Body)
	}

	// D. `_infolist` authorization (401 -> 403 panel -> 404 scope -> 403 !can_view) and action evaluation order.
	visPath := fmt.Sprintf("/admin/_infolist/quick-products/%d", visProd.ID)
	hidPath := fmt.Sprintf("/admin/_infolist/quick-products/%d", hidProd.ID)
	c.Get(visPath).AssertStatus(401)
	outsider.Get(visPath).AssertStatus(403)
	staffClient.Get(visPath).AssertStatus(404)

	callsBefore := actionCanRunCalls.Load()
	viewer.Get(hidPath).AssertStatus(403)
	listOnly.Get(visPath).AssertStatus(403)
	if got := actionCanRunCalls.Load(); got != callsBefore {
		t.Fatalf("header actions must not be evaluated when CanView fails: before=%d after=%d", callsBefore, got)
	}

	// Authorized admin gets title, unmasked infolist phone, filtered actions (unsafe link dropped), and version.
	adminInfoRes := admin.Get(visPath).AssertOK()
	assertSchema(t, "InfolistRecord", adminInfoRes.Body)
	var adminInfo tinoschema.InfolistRecord
	if err := json.Unmarshal([]byte(adminInfoRes.Body), &adminInfo); err != nil {
		t.Fatal(err)
	}
	if adminInfo.Title != "Lan Nguyễn" || !adminInfo.Can.View || !strings.HasPrefix(adminInfo.Version, "v1:") {
		t.Fatalf("unexpected admin InfolistRecord: %+v", adminInfo)
	}
	if got := string(adminInfo.Data["sku"].Raw()); got != `"0901234567"` {
		t.Fatalf("expected unmasked infolist phone, got %s", got)
	}
	if len(adminInfo.Actions) != 2 || adminInfo.Actions[0].Name != "promote" || adminInfo.Actions[1].Name != "open-orders" ||
		adminInfo.Actions[1].URL != fmt.Sprintf("/admin/orders?q=%d", visProd.ID) {
		t.Fatalf("unexpected admin actions: %+v", adminInfo.Actions)
	}

	// Viewer only gets open-orders (not promote).
	viewerInfoRes := viewer.Get(visPath).AssertOK()
	assertSchema(t, "InfolistRecord", viewerInfoRes.Body)
	var viewerInfo tinoschema.InfolistRecord
	if err := json.Unmarshal([]byte(viewerInfoRes.Body), &viewerInfo); err != nil {
		t.Fatal(err)
	}
	if len(viewerInfo.Actions) != 1 || viewerInfo.Actions[0].Name != "open-orders" {
		t.Fatalf("unexpected viewer actions: %+v", viewerInfo.Actions)
	}

	// Staff viewing own record has no permitted actions -> actions key omitted.
	staffInfoRes := staffClient.Get(fmt.Sprintf("/admin/_infolist/quick-products/%d", staffProd.ID)).AssertOK()
	assertSchema(t, "InfolistRecord", staffInfoRes.Body)
	if strings.Contains(staffInfoRes.Body, `"actions"`) {
		t.Fatalf("expected actions omitted when empty: %s", staffInfoRes.Body)
	}

	// Running action with expected_version works, unauthorized returns 403, stale returns 409.
	viewer.PostJSON("/admin/_action/quick-products/promote", map[string]any{
		"key":              strconv.FormatInt(visProd.ID, 10),
		"expected_version": adminInfo.Version,
	}).AssertStatus(403)
	admin.PostJSON("/admin/_action/quick-products/promote", map[string]any{
		"key":              strconv.FormatInt(visProd.ID, 10),
		"expected_version": adminInfo.Version,
	}).AssertOK()
	admin.PostJSON("/admin/_action/quick-products/promote", map[string]any{
		"key":              strconv.FormatInt(visProd.ID, 10),
		"expected_version": adminInfo.Version,
	}).AssertStatus(409)

	// E. Hidden/masked first column never leaks anywhere in `_infolist`, including `title`!
	secretRows := admin.Get("/secret/_rows/secret-items").AssertOK()
	if strings.Contains(secretRows.Body, "079195001234") {
		t.Fatalf("raw id_card leaked into _rows: %s", secretRows.Body)
	}
	secretInfoRes := admin.Get(fmt.Sprintf("/secret/_infolist/secret-items/%d", secretProd.ID)).AssertOK()
	assertSchema(t, "InfolistRecord", secretInfoRes.Body)
	if strings.Contains(secretInfoRes.Body, "079195001234") {
		t.Fatalf("hidden/masked column leaked into _infolist response: %s", secretInfoRes.Body)
	}
	var secretInfo tinoschema.InfolistRecord
	if err := json.Unmarshal([]byte(secretInfoRes.Body), &secretInfo); err != nil {
		t.Fatal(err)
	}
	if want := fmt.Sprintf("hồ sơ %d", secretProd.ID); secretInfo.Title != want {
		t.Fatalf("expected fallback title %q, got %q", want, secretInfo.Title)
	}

	// F. Embedded tables strip quick_view and trashed records omit custom actions.
	now := time.Now().UTC()
	ownerID := adminUser.ID
	liveCake := Cake{Name: "Bông lan", OwnerID: &ownerID}
	trashedCake := Cake{Name: "Su kem cũ", OwnerID: &ownerID, DeletedAt: &now}
	if err := model.Create(ctx, &liveCake); err != nil {
		t.Fatal(err)
	}
	if err := model.Create(ctx, &trashedCake); err != nil {
		t.Fatal(err)
	}
	slice := Slice{CakeID: liveCake.ID, Label: "Miếng 1"}
	if err := model.Create(ctx, &slice); err != nil {
		t.Fatal(err)
	}

	cakeView := admin.Get(fmt.Sprintf("/admin/_schema?page=cakes/%d", liveCake.ID)).AssertOK()
	if strings.Contains(cakeView.Body, `"quick_view"`) {
		t.Fatalf("RelationManager must strip quick_view: %s", cakeView.Body)
	}
	relRows := admin.Get(fmt.Sprintf("/admin/_relations/cakes/%d/slices/_rows", liveCake.ID)).AssertOK()
	if strings.Contains(relRows.Body, `"view":true`) {
		t.Fatalf("RelationManager rows must not emit _can.view from stripped quick_view: %s", relRows.Body)
	}
	opsPage := admin.Get("/admin/_schema?page=ops").AssertOK()
	if strings.Contains(opsPage.Body, `"quick_view"`) {
		t.Fatalf("CustomPage PageTable must strip quick_view: %s", opsPage.Body)
	}

	liveCakeInfo := admin.Get(fmt.Sprintf("/admin/_infolist/cakes/%d", liveCake.ID)).AssertOK()
	assertSchema(t, "InfolistRecord", liveCakeInfo.Body)
	if !strings.Contains(liveCakeInfo.Body, `"name":"bake"`) {
		t.Fatalf("live cake infolist must include custom action bake: %s", liveCakeInfo.Body)
	}
	trashedCakeInfo := admin.Get(fmt.Sprintf("/admin/_infolist/cakes/%d", trashedCake.ID)).AssertOK()
	assertSchema(t, "InfolistRecord", trashedCakeInfo.Body)
	if strings.Contains(trashedCakeInfo.Body, `"actions"`) || !strings.Contains(trashedCakeInfo.Body, `"trashed":true`) {
		t.Fatalf("trashed cake infolist must flag trashed and omit custom actions: %s", trashedCakeInfo.Body)
	}
	staffClient.Get(fmt.Sprintf("/admin/_infolist/cakes/%d", liveCake.ID)).AssertStatus(404)
}
