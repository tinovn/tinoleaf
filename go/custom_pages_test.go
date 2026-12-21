package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type handoverInput struct {
	Shift        string  `json:"shift"`
	Note         string  `json:"note"`
	CategoryID   *int64  `json:"category_id"`
	LockedBranch *string `json:"locked_branch"`
}

func (f *handoverInput) Rules() validation.Rules {
	return validation.For(
		f,
		rule.Field(&f.Shift, rule.Required, rule.In("morning", "evening")),
		rule.Field(&f.Note, rule.Required, rule.Max(500)),
	)
}

type pingKitchenInput struct {
	Station string `json:"station"`
}

func (f *pingKitchenInput) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Station, rule.Required, rule.Min(3)))
}

type emptyPageInput struct{}

func bootError(p tinoleaf.AnyPanel) error {
	_, err := laravel.New(laravel.Options{
		Packages: []laravel.Package{tinoleaf.New(p)},
	})
	return err
}

func validHandoverForm(f *tinoleaf.Form) *tinoleaf.Form {
	return f.Section(
		tinoleaf.NewSection("Ghi chú ca").
			Columns(2).
			Field(
				tinoleaf.NewInputSelect("shift", "Ca trực").
					Option("morning", "Ca sáng").
					Option("evening", "Ca tối").
					Required(),
			).
			Field(
				tinoleaf.NewInputTextarea("note", "Nội dung bàn giao").
					Rows(3).
					MaxLength(500).
					Required(),
			),
	)
}

func TestCustomPagesBootChecks(t *testing.T) {
	orphan := &tinoleaf.Resource[Category, User]{
		Slug: "orphans", Icon: tinoschema.IconDoc, Label: "mục rời", PluralLabel: "Mục rời",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: viewPanel,
		CanView:    func(*Category) auth.Ability[User] { return viewPanel },
		CanCreate:  viewPanel,
		CanUpdate:  func(*Category) auth.Ability[User] { return viewPanel },
		CanDelete:  func(*Category) auth.Ability[User] { return viewPanel },
	}
	usersRes := &tinoleaf.Resource[User, User]{
		Slug: "users", Icon: tinoschema.IconUsers, Label: "người dùng", PluralLabel: "Người dùng",
		Table: func(u *User) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&u.Email).Label("Email"))
		},
		Query:      func(context.Context, *User) *model.Builder[User] { return model.Query[User]() },
		CanViewAny: viewPanel,
		CanView:    func(*User) auth.Ability[User] { return viewPanel },
		CanCreate:  viewPanel,
		CanUpdate:  func(*User) auth.Ability[User] { return viewPanel },
		CanDelete:  func(*User) auth.Ability[User] { return viewPanel },
	}
	cats := categoriesResource(false)

	base := func() *tinoleaf.Panel[User] {
		return tinoleaf.NewPanel[User]("admin").
			Access(viewPanel).
			Resource(cats).
			Resource(usersRes)
	}

	cases := []struct {
		name  string
		panel *tinoleaf.Panel[User]
		want  string
	}{
		{
			name: "missing CanAccess fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca"),
			),
			want: "missing CanAccess",
		},
		{
			name: "PageForm with Save and missing CanSave fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca").
					CanAccess(viewPanel).
					Form(
						tinoleaf.NewPageForm[handoverInput, User]("handover-note", "Sổ bàn giao ca").
							Form(validHandoverForm).
							Save(func(tinoleaf.PageFormContext[User], handoverInput) (tinoleaf.ActionOutcome, error) {
								return tinoleaf.ActionSuccess("Đã lưu"), nil
							}),
					),
			),
			want: "Save(..) configured without CanSave(..)",
		},
		{
			name: "header action without CanRun fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca").
					CanAccess(viewPanel).
					HeaderAction(
						tinoleaf.NewHeaderAction[User]("ping-kitchen", "Nhắc bếp").
							Handle(func(tinoleaf.ActionContext[User]) (tinoleaf.ActionOutcome, error) {
								return tinoleaf.ActionSuccess("Đã nhắc"), nil
							}),
					),
			),
			want: "missing CanRun",
		},
		{
			name: "reserved underscore slug fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("_internal", "Nội bộ").CanAccess(viewPanel),
			),
			want: "reserved",
		},
		{
			name: "reserved profile slug fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("profile", "Hồ sơ").CanAccess(viewPanel),
			),
			want: "reserved",
		},
		{
			name: "slug collision with resource fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("categories", "Danh mục").CanAccess(viewPanel),
			),
			want: "collides with resource",
		},
		{
			name: "slug collision with cluster fails boot",
			panel: base().
				Cluster("van-hanh", "Vận hành", tinoschema.IconActivity).
				CustomPage(tinoleaf.NewCustomPage[User]("van-hanh", "Vận hành").CanAccess(viewPanel)),
			want: "collides with custom page",
		},
		{
			name: "duplicate block IDs fail boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca").
					CanAccess(viewPanel).
					Form(tinoleaf.NewPageForm[emptyPageInput, User]("dup", "Một").Form(validHandoverForm)).
					Form(tinoleaf.NewPageForm[emptyPageInput, User]("dup", "Hai").Form(validHandoverForm)),
			),
			want: "two blocks use the id `dup`",
		},
		{
			name: "duplicate widget ID across dashboard and custom page fails boot",
			panel: base().
				Widget(tinoleaf.NewStatsWidget[User]("shared-kpi").Stat(tinoleaf.StatNumber("A", func(tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
					return tinoleaf.Value(1), nil
				}))).
				CustomPage(
					tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca").
						CanAccess(viewPanel).
						Widgets(
							"kpis",
							tinoleaf.NewStatsWidget[User]("shared-kpi").Stat(tinoleaf.StatNumber("B", func(tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
								return tinoleaf.Value(2), nil
							})),
						),
				),
			want: "two widgets use the id `shared-kpi`",
		},
		{
			name: "PageTable targeting unregistered resource fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca").
					CanAccess(viewPanel).
					Table(
						tinoleaf.NewPageTable[Category, User]("orphans", "Mục rời", orphan).
							Table(func(c *Category) *tinoleaf.Table {
								return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
							}),
					),
			),
			want: "not registered in this panel",
		},
		{
			name: "PageTable with DeleteAction fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca").
					CanAccess(viewPanel).
					Table(
						tinoleaf.NewPageTable[Category, User]("cats", "Danh mục", cats).
							Table(func(c *Category) *tinoleaf.Table {
								return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).DeleteAction()
							}),
					),
			),
			want: "read-only",
		},
		{
			name: "PageTable exposing sensitive credential column fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca").
					CanAccess(viewPanel).
					Table(
						tinoleaf.NewPageTable[User, User]("users-table", "Tài khoản", usersRes).
							Table(func(u *User) *tinoleaf.Table {
								return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&u.Password).Label("Mật khẩu"))
							}),
					),
			),
			want: "sensitive",
		},
		{
			name: "PageForm exposing sensitive credential field fails boot",
			panel: base().CustomPage(
				tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca").
					CanAccess(viewPanel).
					Form(
						tinoleaf.NewPageForm[emptyPageInput, User]("secrets", "Khoá bí mật").
							Form(func(f *tinoleaf.Form) *tinoleaf.Form {
								return f.Section(tinoleaf.NewSection("Khoá").Field(tinoleaf.NewInputText("api_token", "API Token")))
							}),
					),
			),
			want: "sensitive",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := bootError(tc.panel)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}
}

func TestCustomPageHTTPAuthScopingFormsAndActions(t *testing.T) {
	const viewerEmail = "viewer@example.vn"
	const staffAEmail = "staffa@example.vn"
	const staffBEmail = "staffb@example.vn"

	allowOps := func(_ context.Context, u *User) error {
		return auth.Allow(u.IsAdmin && u.Email != viewerEmail)
	}

	var mu sync.Mutex
	defaultBranch := "CN-Q1"
	saved := handoverInput{
		Shift:        "morning",
		Note:         "Ca sáng sẵn sàng",
		LockedBranch: &defaultBranch,
	}

	cats := categoriesResource(false)
	products := &tinoleaf.Resource[Product, User]{
		Slug: "products", Icon: tinoschema.IconCube, Label: "sản phẩm", PluralLabel: "Sản phẩm",
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên")).
				Column(tinoleaf.BelongsTo(tinoleaf.NewTextColumn(&p.CategoryID).Label("Danh mục"), func(c *Category) *string { return &c.Name })).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").VND())
		},
		Infolist: func(p *Product) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Section(tinoleaf.NewInfolistSection("Thông tin").Entry(tinoleaf.NewTextEntry(&p.Name).Label("Tên")))
		},
		Query:      func(context.Context, *User) *model.Builder[Product] { return model.Query[Product]() },
		CanViewAny: viewPanel,
		CanView:    func(*Product) auth.Ability[User] { return viewPanel },
		CanCreate:  onlyOwner,
		CanUpdate:  func(*Product) auth.Ability[User] { return onlyOwner },
		CanDelete:  func(*Product) auth.Ability[User] { return onlyOwner },
	}

	cakes := &tinoleaf.Resource[Cake, User]{
		Slug: "cakes", Icon: tinoschema.IconDoc, Label: "bánh", PluralLabel: "Bánh",
		SoftDelete: func(ck *Cake) **time.Time { return &ck.DeletedAt },
		Table: func(ck *Cake) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&ck.Name).Label("Tên").Searchable().Sortable())
		},
		Infolist: func(ck *Cake) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Section(tinoleaf.NewInfolistSection("Bánh").Entry(tinoleaf.NewTextEntry(&ck.Name).Label("Tên")))
		},
		Query: func(_ context.Context, u *User) *model.Builder[Cake] {
			if u.Email == ownerEmail {
				return model.Query[Cake]()
			}
			return model.Query[Cake]().Where("owner_id", "=", u.ID)
		},
		CanViewAny: allowOps,
		CanView:    func(*Cake) auth.Ability[User] { return allowOps },
		CanCreate:  onlyOwner,
		CanUpdate:  func(*Cake) auth.Ability[User] { return onlyOwner },
		CanDelete:  func(*Cake) auth.Ability[User] { return onlyOwner },
	}

	shiftOps := tinoleaf.NewCustomPage[User]("shift-ops", "Vận hành ca").
		Icon(tinoschema.IconActivity).
		Description("Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.").
		CanAccess(allowOps).
		NavigationBadge(func(ctx context.Context, u *User) (int64, error) {
			count, err := cakes.Query(ctx, u).WhereNull("deleted_at").Count(ctx)
			return int64(count), err
		}).
		HeaderAction(
			tinoleaf.NewHeaderActionWithInput[pingKitchenInput, User]("ping-kitchen", "Nhắc bếp nhận đơn").
				Icon(tinoschema.IconBell).
				Color(tinoschema.ColorInfo).
				ConfirmReason("Nhắc bếp", "Ghi lý do nhắc bếp", 5).
				Field(tinoleaf.NewInputText("station", "Quầy").Required()).
				CanRun(onlyOwner).
				Handle(func(ctx tinoleaf.ActionContext[User], in pingKitchenInput) (tinoleaf.ActionOutcome, error) {
					return tinoleaf.ActionSuccess("Đã nhắc " + in.Station + " (" + ctx.Reason + ")"), nil
				}),
		).
		Widgets(
			"shift-kpis",
			tinoleaf.NewStatsWidget[User]("shift-summary").
				Span(tinoschema.WidgetSpanFull).
				Stat(tinoleaf.StatNumber("Bánh trong phạm vi", func(ctx tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
					n, err := cakes.Query(ctx, ctx.User).WhereNull("deleted_at").Count(ctx)
					return tinoleaf.Value(n), err
				})),
			tinoleaf.NewStatsWidget[User]("admin-only-kpi").
				CanView(onlyOwner).
				Stat(tinoleaf.StatNumber("Nội bộ", func(tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
					return tinoleaf.Value(9), nil
				})),
		).
		Table(
			tinoleaf.NewPageTable[Cake, User]("scoped-cakes", "Bánh mở bán", cakes).
				Description("Chỉ hiện bánh không phải nháp trong phạm vi của bạn.").
				Narrow(func(q *model.Builder[Cake], _ *User) *model.Builder[Cake] {
					// Even if Narrow uses OrWhere, WhereGroup prevents it from escaping cakes.Query(user).
					return q.Where("name", "!=", "Nháp A").OrWhere("name", "=", "Bánh của B")
				}).
				Table(func(ck *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&ck.Name).Label("Tên bánh").Searchable().Sortable()).
						ViewAction().
						PerPage(10)
				}),
		).
		Table(
			tinoleaf.NewPageTable[Product, User]("products-glance", "Sản phẩm nhanh", products).
				Table(func(p *Product) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&p.SKU).Label("SKU").Mono()).
						Column(tinoleaf.BelongsTo(tinoleaf.NewTextColumn(&p.CategoryID).Label("Danh mục"), func(c *Category) *string { return &c.Name })).
						Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").VND()).
						ViewAction().
						PerPage(10)
				}),
		).
		Form(
			tinoleaf.NewPageForm[handoverInput, User]("handover-note", "Sổ bàn giao ca").
				SubmitLabel("Lưu bàn giao").
				CanSave(onlyOwner).
				Form(func(f *tinoleaf.Form) *tinoleaf.Form {
					return f.Section(
						tinoleaf.NewSection("Ghi chú ca hiện tại").
							Columns(2).
							Field(
								tinoleaf.NewInputSelect("shift", "Ca trực").
									Option("morning", "Ca sáng").
									Option("evening", "Ca tối").
									Required(),
							).
							Field(
								tinoleaf.NewInputTextarea("note", "Nội dung bàn giao").
									Rows(3).
									MaxLength(500).
									Required(),
							).
							Field(
								tinoleaf.NewInputSelect("category_id", "Danh mục ưu tiên").
									Relationship(func(c *Category) *string { return &c.Name }),
							).
							Field(
								tinoleaf.NewInputText("locked_branch", "Chi nhánh cố định").
									Disabled(),
							),
					)
				}).
				Fill(func(tinoleaf.PageFormContext[User]) (map[string]any, error) {
					mu.Lock()
					cur := saved
					mu.Unlock()
					var catVal any
					if cur.CategoryID != nil {
						catVal = *cur.CategoryID
					}
					var branchVal any
					if cur.LockedBranch != nil {
						branchVal = *cur.LockedBranch
					}
					// Include sensitive undeclared keys to prove they never leak into JSON.
					return map[string]any{
						"shift":             cur.Shift,
						"note":              cur.Note,
						"category_id":       catVal,
						"locked_branch":     branchVal,
						"password":          "LEAKED-PASSWORD-HASH",
						"api_token":         "LEAKED-API-TOKEN",
						"two_factor_secret": "LEAKED-TOTP-SECRET",
					}, nil
				}).
				Save(func(_ tinoleaf.PageFormContext[User], in handoverInput) (tinoleaf.ActionOutcome, error) {
					mu.Lock()
					saved = in
					mu.Unlock()
					return tinoleaf.ActionSuccess("Đã lưu sổ bàn giao ca"), nil
				}),
		)

	panel := adminPanel().
		NavigationGroup("Vận hành").
		Resource(cats).
		Resource(products).
		Resource(cakes).
		CustomPage(shiftOps)

	c := newApp(t, panel)
	owner := makeUser(t, c, ownerEmail, true, false)
	viewer := makeUser(t, c, viewerEmail, true, false)
	staffA := makeUser(t, c, staffAEmail, true, false)
	staffB := makeUser(t, c, staffBEmail, true, false)

	cat := Category{Name: "Bánh ngọt"}
	if err := model.Create(c.Context(), &cat); err != nil {
		t.Fatal(err)
	}
	prod := Product{Name: "Bánh sừng bò", SKU: "SKU-01", CategoryID: cat.ID, Price: 45000, Visible: true}
	if err := model.Create(c.Context(), &prod); err != nil {
		t.Fatal(err)
	}
	for _, ck := range []Cake{
		{Name: "Bánh của A", OwnerID: &staffA.ID},
		{Name: "Nháp A", OwnerID: &staffA.ID},
		{Name: "Bánh của B", OwnerID: &staffB.ID},
	} {
		row := ck
		if err := model.Create(c.Context(), &row); err != nil {
			t.Fatal(err)
		}
	}

	// 1. Guest gets 401 on every custom page endpoint.
	c.GetJSON("/admin/_schema?page=shift-ops").AssertStatus(401)
	c.GetJSON("/admin/_pages/shift-ops/_tables/scoped-cakes").AssertStatus(401)
	c.GetJSON("/admin/_pages/shift-ops/_forms/handover-note").AssertStatus(401)
	c.PutJSON("/admin/_pages/shift-ops/_forms/handover-note", map[string]any{}).AssertStatus(401)
	c.PostJSON("/admin/_pages/shift-ops/_actions/ping-kitchen", map[string]any{}).AssertStatus(401)

	// 2. Viewer (CanAccess = false): page absent from navigation; 403 beats 422 everywhere.
	asViewer := c.ActingAs(viewer)
	viewerDash := asViewer.GetJSON("/admin/_schema?page=").AssertOK().Body
	if strings.Contains(viewerDash, `"shift-ops"`) {
		t.Fatalf("unauthorized custom page leaked into navigation: %s", viewerDash)
	}
	asViewer.GetJSON("/admin/_schema?page=shift-ops").AssertStatus(403)
	asViewer.GetJSON("/admin/_pages/shift-ops/_tables/scoped-cakes?sort=INVALID_COL").AssertStatus(403)
	asViewer.GetJSON("/admin/_pages/shift-ops/_forms/handover-note").AssertStatus(403)
	asViewer.PutJSON("/admin/_pages/shift-ops/_forms/handover-note", map[string]any{}).AssertStatus(403)
	asViewer.PostJSON("/admin/_pages/shift-ops/_actions/ping-kitchen", map[string]any{}).AssertStatus(403)
	asViewer.GetJSON("/admin/_widgets/shift-summary?range=INVALID").AssertStatus(403)

	// 3. Staff A (CanAccess = true, CanSave = false, ping-kitchen.CanRun = false):
	//    - Valid Page schema, can_save = false, admin-only-kpi & ping-kitchen omitted.
	//    - PUT /_forms/handover-note with empty {} returns 403 (beats 422!).
	//    - POST /_actions/ping-kitchen with empty {} returns 403 (beats 422!).
	//    - GET /_tables/scoped-cakes applies cakes.Query(staffA) AND WhereGroup(Narrow), returning ONLY "Bánh của A" (never "Bánh của B"!).
	asStaffA := c.ActingAs(staffA)
	staffPageBody := asStaffA.GetJSON("/admin/_schema?page=shift-ops").AssertOK().Body
	assertSchema(t, "Page", staffPageBody)
	var staffPage tinoschema.Page
	if err := json.Unmarshal([]byte(staffPageBody), &staffPage); err != nil {
		t.Fatal(err)
	}
	if staffPage.Page.Kind != tinoschema.PageKindCustom || len(staffPage.Actions) != 0 {
		t.Fatalf("unexpected staff custom page: %+v", staffPage)
	}
	if len(staffPage.Blocks) != 4 {
		t.Fatalf("expected 4 visible blocks for staffA, got %d", len(staffPage.Blocks))
	}
	wg, ok := staffPage.Blocks[0].(tinoschema.CustomPageWidgetGroup)
	if !ok || len(wg.Widgets) != 1 {
		t.Fatalf("expected 1 visible widget in group, got %+v", staffPage.Blocks[0])
	}
	fb, ok := staffPage.Blocks[3].(tinoschema.CustomPageFormBlock)
	if !ok || fb.CanSave {
		t.Fatalf("expected can_save=false for staffA, got %+v", staffPage.Blocks[3])
	}

	asStaffA.PutJSON("/admin/_pages/shift-ops/_forms/handover-note", map[string]any{}).AssertStatus(403)
	asStaffA.PostJSON("/admin/_pages/shift-ops/_actions/ping-kitchen", map[string]any{}).AssertStatus(403)
	asStaffA.GetJSON("/admin/_widgets/admin-only-kpi").AssertStatus(403)

	kpiBody := asStaffA.GetJSON("/admin/_widgets/shift-summary").AssertOK().Body
	assertSchema(t, "StatsData", kpiBody)

	cakesRowsBody := asStaffA.GetJSON("/admin/_pages/shift-ops/_tables/scoped-cakes").AssertOK().Body
	assertSchema(t, "Rows", cakesRowsBody)
	var cakesRows tinoschema.Rows
	if err := json.Unmarshal([]byte(cakesRowsBody), &cakesRows); err != nil {
		t.Fatal(err)
	}
	if cakesRows.Total != 1 || len(cakesRows.Data) != 1 {
		t.Fatalf("expected strictly 1 scoped cake for staffA, got total=%d data=%+v", cakesRows.Total, cakesRows.Data)
	}
	var gotName string
	_ = json.Unmarshal(cakesRows.Data[0].Values["name"].Raw(), &gotName)
	if gotName != "Bánh của A" {
		t.Fatalf("expected 'Bánh của A', got %q", gotName)
	}
	if !cakesRows.Data[0].Can.View {
		t.Fatalf("expected _can.view = true on ViewAction PageTable, got %+v", cakesRows.Data[0].Can)
	}
	// ?trashed=with is rejected with 422 on read-only PageTable even when Cake has SoftDelete.
	asStaffA.GetJSON("/admin/_pages/shift-ops/_tables/scoped-cakes?trashed=with").AssertStatus(422)

	// 4. Form GET strips undeclared credential keys (`password`, `api_token`, `two_factor_secret`).
	recBody := asStaffA.GetJSON("/admin/_pages/shift-ops/_forms/handover-note").AssertOK().Body
	assertSchema(t, "Record", recBody)
	for _, secret := range []string{"password", "api_token", "two_factor_secret", "LEAKED-"} {
		if strings.Contains(recBody, secret) {
			t.Fatalf("sensitive key %q leaked into GET _forms response: %s", secret, recBody)
		}
	}

	// 5. Owner (CanSave = true, ping-kitchen.CanRun = true):
	//    - Oversized body (> 256 KB) returns 413.
	//    - Invalid form returns 422 ValidationError.
	//    - Disabled field (`locked_branch`) ignores tampering and keeps "CN-Q1".
	//    - Relationship options endpoint returns scoped choices.
	//    - Valid PUT returns 200 ActionResult and persists values.
	//    - POST /_actions/ping-kitchen validates reason/fields (422) and runs handler (200).
	asOwner := c.ActingAs(owner)
	asOwner.PutJSON("/admin/_pages/shift-ops/_forms/handover-note", map[string]any{
		"shift": "morning",
		"note":  strings.Repeat("a", 260*1024),
	}).AssertStatus(413)

	errPut := asOwner.PutJSON("/admin/_pages/shift-ops/_forms/handover-note", map[string]any{
		"shift": "",
		"note":  "",
	}).AssertStatus(422)
	assertSchema(t, "ValidationError", errPut.Body)

	optsBody := asOwner.GetJSON("/admin/_pages/shift-ops/_forms/handover-note/_options/category_id").AssertOK().Body
	assertSchema(t, "Options", optsBody)

	okPut := asOwner.PutJSON("/admin/_pages/shift-ops/_forms/handover-note", map[string]any{
		"shift":         "evening",
		"note":          "Đã kiểm kho cuối ca chiều",
		"category_id":   strconv.FormatInt(cat.ID, 10),
		"locked_branch": "TAMPERED-BRANCH",
	}).AssertOK()
	assertSchema(t, "ActionResult", okPut.Body)

	reloadedBody := asOwner.GetJSON("/admin/_pages/shift-ops/_forms/handover-note").AssertOK().Body
	assertSchema(t, "Record", reloadedBody)
	var reloaded tinoschema.Record
	if err := json.Unmarshal([]byte(reloadedBody), &reloaded); err != nil {
		t.Fatal(err)
	}
	var gotBranch string
	_ = json.Unmarshal(reloaded.Data["locked_branch"].Raw(), &gotBranch)
	if gotBranch != "CN-Q1" {
		t.Fatalf("disabled locked_branch was tampered: got %q, want CN-Q1", gotBranch)
	}
	if reloaded.Labels["category_id"] != "Bánh ngọt" {
		t.Fatalf("expected category_id label 'Bánh ngọt', got %+v", reloaded.Labels)
	}

	asOwner.PostJSON("/admin/_pages/shift-ops/_actions/ping-kitchen", map[string]any{}).AssertStatus(422)
	okAct := asOwner.PostJSON("/admin/_pages/shift-ops/_actions/ping-kitchen", map[string]any{
		"reason": "Đơn gấp bàn 4",
		"data":   map[string]any{"station": "Quầy bánh nóng"},
	}).AssertOK()
	assertSchema(t, "ActionResult", okAct.Body)
	if !strings.Contains(okAct.Body, "Đã nhắc Quầy bánh nóng (Đơn gấp bàn 4)") {
		t.Fatalf("unexpected action outcome: %s", okAct.Body)
	}
}

func TestCustomPageTableRespectsTargetResourceCanViewAnyAndClusterNav(t *testing.T) {
	// Categories resource requires isAdmin (`staff@example.vn` is denied CanViewAny).
	cats := categoriesResource(false)
	catBoard := tinoleaf.NewCustomPage[User]("cat-board", "Bảng danh mục").
		CanAccess(viewPanel).
		Table(
			tinoleaf.NewPageTable[Category, User]("cat-table", "Danh mục", cats).
				Table(func(c *Category) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
				}),
		)

	panel := adminPanel().
		Cluster("van-hanh", "Vận hành", tinoschema.IconActivity).
		ClusterSection("Theo dõi").
		Resource(cats).
		CustomPage(catBoard)

	c := newApp(t, panel)
	owner := makeUser(t, c, ownerEmail, true, false)
	staff := makeUser(t, c, staffEmail, true, false)

	cat := Category{Name: "Bánh mì"}
	if err := model.Create(c.Context(), &cat); err != nil {
		t.Fatal(err)
	}

	// Staff can access cat-board, sees cluster nav with only cat-board (categories hidden),
	// cat-table block is hidden from _schema, and direct GET /_tables/cat-table?sort=BAD returns 403 (not 422!).
	asStaff := c.ActingAs(staff)
	staffPageBody := asStaff.GetJSON("/admin/_schema?page=cat-board").AssertOK().Body
	assertSchema(t, "Page", staffPageBody)
	var staffPage tinoschema.Page
	if err := json.Unmarshal([]byte(staffPageBody), &staffPage); err != nil {
		t.Fatal(err)
	}
	if len(staffPage.Blocks) != 0 {
		t.Fatalf("expected 0 visible blocks when target resource denies CanViewAny, got %+v", staffPage.Blocks)
	}
	if staffPage.Cluster == nil || staffPage.Cluster.Slug != "van-hanh" || len(staffPage.Cluster.Sections) != 1 ||
		len(staffPage.Cluster.Sections[0].Items) != 1 || staffPage.Cluster.Sections[0].Items[0].Page != "cat-board" {
		t.Fatalf("unexpected cluster nav for staff: %+v", staffPage.Cluster)
	}
	asStaff.GetJSON("/admin/_pages/cat-board/_tables/cat-table?sort=BAD_COL").AssertStatus(403)

	// Owner sees both cluster items and gets 200 Rows on cat-table.
	asOwner := c.ActingAs(owner)
	ownerRowsBody := asOwner.GetJSON("/admin/_pages/cat-board/_tables/cat-table").AssertOK().Body
	assertSchema(t, "Rows", ownerRowsBody)
	if !strings.Contains(ownerRowsBody, "Bánh mì") {
		t.Fatalf("expected 'Bánh mì' in owner rows: %s", ownerRowsBody)
	}
}
