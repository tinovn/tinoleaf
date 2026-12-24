package tinoleaf_test

// Phase 04 (v1.15): DateRangeFilter and sentence-based FilterQuery (?rules=) tests across _schema,
// _rows, and _export.

import (
	"context"
	json "encoding/json/v2"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/date"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	dbschema "go.laravel.com/schema"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type AdvOrder struct {
	ID             int64      `json:"id"`
	Code           string     `json:"code"`
	Branch         string     `json:"branch"`
	CustomerID     *int64     `json:"customer_id"`
	Status         string     `json:"status"`
	Total          *int64     `json:"total"`
	ItemsCount     *int       `json:"items_count"`
	IsPriority     bool       `json:"is_priority"`
	PlacedAt       time.Time  `json:"placed_at"`
	DeliveryDate   *date.Date `json:"delivery_date"`
	Note           *string    `json:"note"`
	InternalSecret *string    `json:"internal_secret"`
	DeletedAt      *time.Time `json:"deleted_at"`
	CreatedAt      time.Time  `json:"created_at"`
	UpdatedAt      time.Time  `json:"updated_at"`
}

func createAdvOrdersTable(ctx context.Context) error {
	return dbschema.Create(ctx, "adv_orders", func(t *dbschema.Blueprint) {
		t.ID()
		t.String("code")
		t.String("branch").Default("HCM")
		t.BigInteger("customer_id").Nullable()
		t.String("status").Default("new")
		t.BigInteger("total").Nullable()
		t.Integer("items_count").Nullable()
		t.Boolean("is_priority").Default(false)
		t.Timestamp("placed_at")
		t.Date("delivery_date").Nullable()
		t.Text("note").Nullable()
		t.String("internal_secret").Nullable()
		t.SoftDeletes()
		t.Timestamps()
	})
}

const (
	advAdminEmail  = "adv-admin@example.vn"
	advStaffEmail  = "adv-staff@example.vn"
	advViewerEmail = "adv-viewer@example.vn"
)

type advAppFixture struct {
	c                    *laraveltest.Client
	admin, staff, viewer *laraveltest.Client
	loc                  *time.Location
}

func newAdvApp(t *testing.T) advAppFixture {
	t.Helper()
	loc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatal(err)
	}
	allowPanel := func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
	deny := func(_ context.Context, _ *User) error { return auth.Allow(false) }

	customers := &tinoleaf.Resource[RelCustomer, User]{
		Slug:        "adv-customers",
		Icon:        tinoschema.IconUser,
		Label:       "khách hàng",
		PluralLabel: "Khách hàng",
		SoftDelete:  func(c *RelCustomer) **time.Time { return &c.DeletedAt },
		Table: func(c *RelCustomer) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
		},
		Form: func(c *RelCustomer) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên"))
		},
		Query: func(_ context.Context, u *User) *model.Builder[RelCustomer] {
			if u.Email == advStaffEmail {
				return model.Query[RelCustomer]().Where("rel_customers.branch", "=", "HCM")
			}
			return model.Query[RelCustomer]()
		},
		CanViewAny: func(_ context.Context, u *User) error {
			return auth.Allow(u.IsAdmin && u.Email != advViewerEmail)
		},
		CanView: func(*RelCustomer) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				return auth.Allow(u.IsAdmin && u.Email != advViewerEmail)
			}
		},
		CanCreate: deny,
		CanUpdate: func(*RelCustomer) auth.Ability[User] { return deny },
		CanDelete: func(*RelCustomer) auth.Ability[User] { return deny },
	}

	orders := &tinoleaf.Resource[AdvOrder, User]{
		Slug:        "adv-orders",
		Icon:        tinoschema.IconClipboard,
		Label:       "đơn hàng",
		PluralLabel: "Đơn hàng",
		SoftDelete:  func(o *AdvOrder) **time.Time { return &o.DeletedAt },
		Table: func(o *AdvOrder) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã đơn").Sortable().Searchable()).
				Column(tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách hàng").Relationship(func(c *RelCustomer) *string { return &c.Name }).Sortable().Searchable()).
				Column(tinoleaf.NewNumberColumn(&o.ItemsCount).Label("Số món").Sortable()).
				Column(tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng").Sortable()).
				Column(
					tinoleaf.NewBadgeColumn(&o.Status).
						Label("Trạng thái").
						Option("new", "Mới", tinoschema.ColorWarning).
						Option("ship", "Đang giao", tinoschema.ColorInfo).
						Option("paid", "Đã thanh toán", tinoschema.ColorSuccess).
						Option("cancel", "Đã huỷ", tinoschema.ColorNeutral),
				).
				Column(tinoleaf.NewToggleColumn(&o.IsPriority).Label("Ưu tiên")).
				Column(tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt").Sortable()).
				Column(tinoleaf.NewDateColumn(&o.DeliveryDate).Label("Ngày giao")).
				Filter(tinoleaf.NewDateRangeFilter(&o.PlacedAt).Label("Ngày đặt").Presets()).
				Filter(tinoleaf.NewDateRangeFilter(&o.DeliveryDate).Label("Ngày giao").MinDate("2026-01-01").MaxDate("2026-12-31")).
				AdvancedFilters().
				AdvancedFilterField(tinoleaf.NewMoneyFilterField(&o.Total).Label("Tổng tiền")).
				AdvancedFilterField(tinoleaf.NewTextFilterField(&o.Note).Label("Ghi chú")).
				DefaultSort(&o.Code, tinoleaf.Asc).
				DeleteAction().
				RestoreAction().
				ExportCSV(tinoleaf.NewCSVExport[User]().Filename("adv-orders.csv").CanExport(allowPanel))
		},
		Form: func(o *AdvOrder) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&o.Code).Label("Mã đơn"))
		},
		Query: func(_ context.Context, u *User) *model.Builder[AdvOrder] {
			if u.Email == advStaffEmail {
				return model.Query[AdvOrder]().Where("adv_orders.branch", "=", "HCM")
			}
			return model.Query[AdvOrder]()
		},
		CanViewAny: allowPanel,
		CanView:    func(*AdvOrder) auth.Ability[User] { return allowPanel },
		CanCreate:  deny,
		CanUpdate:  func(*AdvOrder) auth.Ability[User] { return deny },
		CanDelete:  func(*AdvOrder) auth.Ability[User] { return allowPanel },
		CanRestore: func(*AdvOrder) auth.Ability[User] { return allowPanel },
	}

	plainCategories := &tinoleaf.Resource[Category, User]{
		Slug:        "plain-categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(cat *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&cat.Name).Label("Tên"))
		},
		Form: func(cat *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&cat.Name).Label("Tên"))
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: allowPanel,
		CanView:    func(*Category) auth.Ability[User] { return allowPanel },
		CanCreate:  deny,
		CanUpdate:  func(*Category) auth.Ability[User] { return deny },
		CanDelete:  func(*Category) auth.Ability[User] { return deny },
	}

	panel := adminPanel().
		Timezone("Asia/Ho_Chi_Minh").
		Resource(orders).
		Resource(customers).
		Resource(plainCategories)
	c := newApp(t, panel)

	return advAppFixture{
		c:      c,
		admin:  c.ActingAs(makeUser(t, c, advAdminEmail, true, false)),
		staff:  c.ActingAs(makeUser(t, c, advStaffEmail, true, false)),
		viewer: c.ActingAs(makeUser(t, c, advViewerEmail, true, false)),
		loc:    loc,
	}
}

func (f advAppFixture) tsHCM(year, month, day, hour, min, sec int) time.Time {
	return time.Date(year, time.Month(month), day, hour, min, sec, 0, f.loc).UTC()
}

func advDate(t *testing.T, iso string) *date.Date {
	t.Helper()
	d, err := date.Parse(iso)
	if err != nil {
		t.Fatal(err)
	}
	return &d
}

func advRowCodes(t *testing.T, client *laraveltest.Client, query string) []string {
	t.Helper()
	target := "/admin/_rows/adv-orders"
	if query != "" {
		target += "?" + query
	}
	res := client.Get(target).AssertOK()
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

func advExportCodes(t *testing.T, client *laraveltest.Client, query string) []string {
	t.Helper()
	target := "/admin/_export/adv-orders"
	if query != "" {
		target += "?" + query
	}
	res := client.Get(target).AssertOK()
	body := strings.TrimPrefix(res.Body, "\uFEFF")
	lines := strings.Split(strings.TrimSpace(body), "\n")
	if len(lines) <= 1 {
		return nil
	}
	var out []string
	for _, line := range lines[1:] {
		if line == "" {
			continue
		}
		first, _, _ := strings.Cut(line, ",")
		out = append(out, strings.Trim(first, `"`))
	}
	return out
}

func TestPanelCheckValidatesDateRangeBoundsAndAdvancedFilterSecurity(t *testing.T) {
	allow := func(context.Context, *User) error { return nil }
	makeRes := func(slug string, tableFn func(*AdvOrder) *tinoleaf.Table) *tinoleaf.Resource[AdvOrder, User] {
		return &tinoleaf.Resource[AdvOrder, User]{
			Slug:        slug,
			Icon:        tinoschema.IconClipboard,
			Label:       "đơn",
			PluralLabel: "Đơn",
			Table:       tableFn,
			Form: func(o *AdvOrder) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&o.Code))
			},
			Query:      func(context.Context, *User) *model.Builder[AdvOrder] { return model.Query[AdvOrder]() },
			CanViewAny: allow,
			CanView:    func(*AdvOrder) auth.Ability[User] { return allow },
			CanCreate:  allow,
			CanUpdate:  func(*AdvOrder) auth.Ability[User] { return allow },
			CanDelete:  func(*AdvOrder) auth.Ability[User] { return allow },
		}
	}

	cases := []struct {
		name  string
		table func(*AdvOrder) *tinoleaf.Table
		want  []string
	}{
		{
			name: "default_from after default_to",
			table: func(o *AdvOrder) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&o.Code)).
					Filter(tinoleaf.NewDateRangeFilter(&o.PlacedAt).DefaultRange("2026-12-20", "2026-12-01"))
			},
			want: []string{"default_from"},
		},
		{
			name: "non-existent calendar date Feb 30",
			table: func(o *AdvOrder) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&o.Code)).
					Filter(tinoleaf.NewDateRangeFilter(&o.PlacedAt).MinDate("2026-02-30"))
			},
			want: []string{"2026-02-30"},
		},
		{
			name: "sensitive column in AdvancedFilterField",
			table: func(o *AdvOrder) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&o.Code)).
					AdvancedFilterField(tinoleaf.NewTextFilterField(&o.InternalSecret).Label("Bí mật"))
			},
			want: []string{"internal_secret", "sensitive"},
		},
		{
			name: "select advanced filter without options",
			table: func(o *AdvOrder) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&o.Code)).
					AdvancedFilterField(tinoleaf.NewSelectFilterField(&o.Status))
			},
			want: []string{"status", "option"},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := bootError(adminPanel().Resource(makeRes("orders", tc.table)))
			if err == nil {
				t.Fatalf("expected Check() error containing %v, got nil", tc.want)
			}
			for _, sub := range tc.want {
				if !strings.Contains(err.Error(), sub) {
					t.Fatalf("expected error containing %q, got: %v", sub, err)
				}
			}
		})
	}
}

func TestSchemaExposesV115FiltersAndGatesBelongsToForUnauthorizedUsers(t *testing.T) {
	f := newAdvApp(t)

	res := f.admin.Get("/admin/_schema?page=adv-orders").AssertOK()
	assertSchema(t, "Page", res.Body)
	var adminPage tinoschema.Page
	if err := json.Unmarshal([]byte(res.Body), &adminPage); err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, spec := range adminPage.Table.AdvancedFilters {
		names = append(names, spec.Name)
		if spec.Name == "total" {
			if spec.Label != "Tổng tiền" || spec.Kind != tinoschema.FilterFieldMoney || spec.Currency != "VND" {
				t.Fatalf("unexpected total spec: %+v", spec)
			}
		}
	}
	wantNames := []string{
		"code", "customer_id", "items_count", "total", "status",
		"is_priority", "placed_at", "delivery_date", "note",
	}
	if !slices.Equal(names, wantNames) {
		t.Fatalf("admin advanced_filters: got %v, want %v", names, wantNames)
	}

	// viewer cannot view AdvCustomerResource: customer_id must be omitted from _schema.
	vRes := f.viewer.Get("/admin/_schema?page=adv-orders").AssertOK()
	assertSchema(t, "Page", vRes.Body)
	var viewerPage tinoschema.Page
	if err := json.Unmarshal([]byte(vRes.Body), &viewerPage); err != nil {
		t.Fatal(err)
	}
	for _, spec := range viewerPage.Table.AdvancedFilters {
		if spec.Name == "customer_id" {
			t.Fatalf("customer_id leaked to viewer without CanViewAny: %+v", viewerPage.Table.AdvancedFilters)
		}
	}
}

func TestDateRangeFilterHonorsPanelTimezoneMidnightBoundariesAndOpenRanges(t *testing.T) {
	f := newAdvApp(t)
	ctx := f.c.Context()

	seed := []AdvOrder{
		{Code: "O-NOV30-END", Branch: "HCM", Status: "new", PlacedAt: f.tsHCM(2026, 11, 30, 23, 59, 59), DeliveryDate: advDate(t, "2026-12-01")},
		{Code: "O-DEC01-START", Branch: "HCM", Status: "new", PlacedAt: f.tsHCM(2026, 12, 1, 0, 0, 0), DeliveryDate: advDate(t, "2026-12-02")},
		{Code: "O-DEC02-END", Branch: "HCM", Status: "new", PlacedAt: f.tsHCM(2026, 12, 2, 23, 59, 59), DeliveryDate: advDate(t, "2026-12-05")},
		{Code: "O-DEC03-START", Branch: "HCM", Status: "new", PlacedAt: f.tsHCM(2026, 12, 3, 0, 0, 0)},
	}
	for i := range seed {
		if err := model.Create(ctx, &seed[i]); err != nil {
			t.Fatal(err)
		}
	}

	if got := advRowCodes(t, f.admin, "filter[placed_at]=2026-12-01..2026-12-02"); !slices.Equal(got, []string{"O-DEC01-START", "O-DEC02-END"}) {
		t.Fatalf("closed range _rows: got %v", got)
	}
	if got := advExportCodes(t, f.admin, "filter[placed_at]=2026-12-01..2026-12-02"); !slices.Equal(got, []string{"O-DEC01-START", "O-DEC02-END"}) {
		t.Fatalf("closed range _export: got %v", got)
	}
	if got := advRowCodes(t, f.admin, "filter[placed_at]=2026-12-02.."); !slices.Equal(got, []string{"O-DEC02-END", "O-DEC03-START"}) {
		t.Fatalf("open upper range: got %v", got)
	}
	if got := advRowCodes(t, f.admin, "filter[placed_at]=..2026-12-01"); !slices.Equal(got, []string{"O-DEC01-START", "O-NOV30-END"}) {
		t.Fatalf("open lower range: got %v", got)
	}
	if got := advRowCodes(t, f.admin, "filter[placed_at]="); len(got) != 4 {
		t.Fatalf("empty range should be ignored, got %v", got)
	}
	if got := advRowCodes(t, f.admin, "filter[placed_at]=.."); len(got) != 4 {
		t.Fatalf(".. range should be ignored, got %v", got)
	}
	if got := advRowCodes(t, f.admin, "filter[delivery_date]=2026-12-01..2026-12-02"); !slices.Equal(got, []string{"O-DEC01-START", "O-NOV30-END"}) {
		t.Fatalf("pure date column range: got %v", got)
	}

	assertValidationField := func(path, field string) {
		t.Helper()
		res := f.admin.Get(path).AssertStatus(422)
		var body struct {
			Errors map[string][]string `json:"errors"`
		}
		if err := json.Unmarshal([]byte(res.Body), &body, json.RejectUnknownMembers(false)); err != nil {
			t.Fatalf("unmarshal 422 body: %v: %s", err, res.Body)
		}
		if len(body.Errors[field]) == 0 {
			t.Fatalf("expected validation error at %q, got: %s", field, res.Body)
		}
	}

	for _, bad := range []string{
		"filter[placed_at]=2026-12-05..2026-12-01",
		"filter[placed_at]=2026-02-30..2026-03-01",
		"filter[placed_at]=2026-12-01",
		"filter[placed_at]=not-a-date..2026-12-01",
	} {
		assertValidationField("/admin/_rows/adv-orders?"+bad, "filter.placed_at")
	}

	assertValidationField("/admin/_rows/adv-orders?filter[delivery_date]=2025-12-31..2026-01-10", "filter.delivery_date")
}

func TestFilterQueryEvaluatesAllAndAnyRulesAndMatchesCSVExport(t *testing.T) {
	f := newAdvApp(t)
	ctx := f.c.Context()

	mai := RelCustomer{Name: "Đặng Thị Mai", Branch: "HCM"}
	if err := model.Create(ctx, &mai); err != nil {
		t.Fatal(err)
	}
	an := RelCustomer{Name: "Nguyễn Văn An", Branch: "HCM"}
	if err := model.Create(ctx, &an); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	trashedCust := RelCustomer{Name: "Khách đã xóa", Branch: "HCM", DeletedAt: &now}
	if err := model.Create(ctx, &trashedCust); err != nil {
		t.Fatal(err)
	}

	t1, i1, n1 := int64(550_000), 3, "Giao gấp buổi sáng"
	t2, i2, n2 := int64(250_000), 1, ""
	seed := []AdvOrder{
		{
			Code: "ORD-1", Branch: "HCM", CustomerID: &mai.ID, Status: "new",
			Total: &t1, ItemsCount: &i1, IsPriority: true,
			PlacedAt: f.tsHCM(2026, 12, 10, 9, 30, 0), DeliveryDate: advDate(t, "2026-12-11"), Note: &n1,
		},
		{
			Code: "ORD-2", Branch: "HCM", CustomerID: &an.ID, Status: "paid",
			Total: &t2, ItemsCount: &i2, IsPriority: false,
			PlacedAt: f.tsHCM(2026, 12, 12, 22, 15, 0), Note: &n2,
		},
		{
			Code: "ORD-3", Branch: "HCM", CustomerID: &trashedCust.ID, Status: "ship",
			PlacedAt: f.tsHCM(2026, 12, 15, 14, 0, 0),
		},
	}
	for i := range seed {
		if err := model.Create(ctx, &seed[i]); err != nil {
			t.Fatal(err)
		}
	}

	allRules := `{"match":"all","rules":[{"field":"total","op":"between","value":200000,"value_to":600000},{"field":"note","op":"contains","value":"giao gap"},{"field":"customer_id","op":"contains","value":"dang thi"},{"field":"is_priority","op":"eq","value":true}]}`
	qAll := "rules=" + url.QueryEscape(allRules)
	if got := advRowCodes(t, f.admin, qAll); !slices.Equal(got, []string{"ORD-1"}) {
		t.Fatalf("match all _rows: got %v", got)
	}
	if got := advExportCodes(t, f.admin, qAll); !slices.Equal(got, []string{"ORD-1"}) {
		t.Fatalf("match all _export: got %v", got)
	}

	emptyNote := `{"match":"all","rules":[{"field":"note","op":"is_empty"}]}`
	if got := advRowCodes(t, f.admin, "rules="+url.QueryEscape(emptyNote)); !slices.Equal(got, []string{"ORD-2", "ORD-3"}) {
		t.Fatalf("is_empty on text (empty string + NULL): got %v", got)
	}

	for _, field := range []string{"total", "items_count", "customer_id"} {
		payload := `{"match":"all","rules":[{"field":"` + field + `","op":"is_empty"}]}`
		if got := advRowCodes(t, f.admin, "rules="+url.QueryEscape(payload)); !slices.Equal(got, []string{"ORD-3"}) {
			t.Fatalf("is_empty on %s: got %v", field, got)
		}
	}

	anyRules := `{"match":"any","rules":[{"field":"placed_at","op":"eq","value":"2026-12-12"},{"field":"status","op":"eq","value":"ship"}]}`
	qAny := "rules=" + url.QueryEscape(anyRules)
	if got := advRowCodes(t, f.admin, qAny); !slices.Equal(got, []string{"ORD-2", "ORD-3"}) {
		t.Fatalf("match any _rows: got %v", got)
	}
	if got := advExportCodes(t, f.admin, qAny); !slices.Equal(got, []string{"ORD-2", "ORD-3"}) {
		t.Fatalf("match any _export: got %v", got)
	}
}

func TestSecurityAnyMatchNeverEscapesResourceScopeOrSoftDeletesAndRejectsBadRules(t *testing.T) {
	f := newAdvApp(t)
	ctx := f.c.Context()
	now := time.Now().UTC()
	tot := int64(100_000)
	sec := "top-secret"

	seed := []AdvOrder{
		{Code: "HCM-LIVE", Branch: "HCM", Status: "new", Total: &tot, PlacedAt: f.tsHCM(2026, 12, 10, 10, 0, 0), InternalSecret: &sec},
		{Code: "HCM-TRASHED", Branch: "HCM", Status: "new", Total: &tot, PlacedAt: f.tsHCM(2026, 12, 10, 11, 0, 0), DeletedAt: &now},
		{Code: "HN-OTHER-BRANCH", Branch: "HN", Status: "new", Total: &tot, PlacedAt: f.tsHCM(2026, 12, 10, 12, 0, 0)},
	}
	for i := range seed {
		if err := model.Create(ctx, &seed[i]); err != nil {
			t.Fatal(err)
		}
	}

	// Broad OR query (status = new OR total >= 0) executed by staff (scoped to branch = HCM):
	// MUST return ONLY HCM-LIVE, never HN-OTHER-BRANCH or HCM-TRASHED!
	broadOR := `{"match":"any","rules":[{"field":"status","op":"eq","value":"new"},{"field":"total","op":"gte","value":0}]}`
	qBroad := "rules=" + url.QueryEscape(broadOR)
	if got := advRowCodes(t, f.staff, qBroad); !slices.Equal(got, []string{"HCM-LIVE"}) {
		t.Fatalf("SECURITY: match=any escaped scope or trash in _rows: got %v", got)
	}
	if got := advExportCodes(t, f.staff, qBroad); !slices.Equal(got, []string{"HCM-LIVE"}) {
		t.Fatalf("SECURITY: match=any escaped scope or trash in _export: got %v", got)
	}

	// viewer cannot view AdvCustomerResource: filtering on customer_id MUST fail with 422 on rules.
	relProbe := `{"match":"all","rules":[{"field":"customer_id","op":"contains","value":"Mai"}]}`
	f.viewer.Get("/admin/_rows/adv-orders?rules=" + url.QueryEscape(relProbe)).
		AssertStatus(422).
		AssertJSONPathWhere[[]any]("errors.rules", func(v []any) bool { return len(v) > 0 })

	var elevenBuilder strings.Builder
	elevenBuilder.WriteString(`{"match":"all","rules":[`)
	for i := range 11 {
		if i > 0 {
			elevenBuilder.WriteByte(',')
		}
		elevenBuilder.WriteString(`{"field":"status","op":"eq","value":"new"}`)
	}
	elevenBuilder.WriteString(`]}`)

	invalidPayloads := []string{
		`{"match":"all","rules":[{"field":"internal_secret","op":"contains","value":"secret"}]}`,
		`{"match":"all","rules":[{"field":"deleted_at","op":"is_not_empty"}]}`,
		`{"match":"all","rules":[{"field":"total","op":"contains","value":"100"}]}`,
		`{"match":"all","rules":[{"field":"is_priority","op":"neq","value":true}]}`,
		`{"match":"all","rules":[{"field":"status","op":"eq","value":"archived"}]}`,
		`{"match":"all","rules":[{"field":"total","op":"between","value":500,"value_to":100}]}`,
		elevenBuilder.String(),
		`{"match":"all","rules":[{"field":"note","op":"eq","value":"` + strings.Repeat("a", 201) + `"}]}`,
		`{"match":"all","rules":[{"field":"note","op":"eq","value":"` + strings.Repeat("x", 2050) + `"}]}`,
	}

	for _, payload := range invalidPayloads {
		f.admin.Get("/admin/_rows/adv-orders?rules=" + url.QueryEscape(payload)).
			AssertStatus(422).
			AssertJSONPathWhere[[]any]("errors.rules", func(v []any) bool { return len(v) > 0 })
	}

	// Table without AdvancedFilters enabled rejects ?rules= with 422 on rules.
	plainRules := `{"match":"all","rules":[{"field":"name","op":"contains","value":"a"}]}`
	f.admin.Get("/admin/_rows/plain-categories?rules=" + url.QueryEscape(plainRules)).
		AssertStatus(422).
		AssertJSONPathWhere[[]any]("errors.rules", func(v []any) bool { return len(v) > 0 })
}

func TestRulesRelativeToTodayFollowMidnightInThePanelsTimezone(t *testing.T) {
	f := newAdvApp(t)
	ctx := f.c.Context()
	seed := []AdvOrder{
		{Code: "A-DAY-BEFORE", PlacedAt: f.tsHCM(2026, 12, 23, 23, 59, 59), DeliveryDate: advDate(t, "2026-12-23")},
		{Code: "B-DAY-START", PlacedAt: f.tsHCM(2026, 12, 24, 0, 0, 0), DeliveryDate: advDate(t, "2026-12-24")},
		{Code: "C-DAY-END", PlacedAt: f.tsHCM(2026, 12, 24, 23, 59, 59), DeliveryDate: advDate(t, "2026-12-24")},
		{Code: "D-SEVEN-DAYS", PlacedAt: f.tsHCM(2026, 12, 31, 23, 59, 59), DeliveryDate: advDate(t, "2026-12-31")},
		{Code: "E-EIGHT-DAYS", PlacedAt: f.tsHCM(2027, 1, 1, 0, 0, 0), DeliveryDate: advDate(t, "2027-01-01")},
		{Code: "F-NO-DELIVERY", PlacedAt: f.tsHCM(2026, 12, 1, 9, 0, 0)},
	}
	for i := range seed {
		seed[i].Branch, seed[i].Status = "HCM", "new"
		if err := model.Create(ctx, &seed[i]); err != nil {
			t.Fatal(err)
		}
	}
	query := func(rule string) string {
		return "rules=" + url.QueryEscape(`{"match":"all","rules":[`+rule+`]}`)
	}
	check := func(rule, want string) {
		t.Helper()
		got := ""
		for _, code := range advRowCodes(t, f.admin, query(rule)) {
			got += code[:1]
		}
		if got != want {
			t.Errorf("%s: got %q, want %q", rule, got, want)
		}
	}

	// 01:30 on 24/12 in Vietnam, still 23/12 in UTC.
	f.admin.TravelTo(f.tsHCM(2026, 12, 24, 1, 30, 0))
	for field, past := range map[string]string{"placed_at": "AF", "delivery_date": "A"} {
		check(`{"field":"`+field+`","op":"today"}`, "BC")
		check(`{"field":"`+field+`","op":"past"}`, past)
		check(`{"field":"`+field+`","op":"upcoming"}`, "BCDE")
		check(`{"field":"`+field+`","op":"next_days","value":7}`, "BCD")
		check(`{"field":"`+field+`","op":"next_days","value":8}`, "BCDE")
	}

	// One second before that midnight, on the same UTC day, today is 23/12.
	f.admin.TravelTo(f.tsHCM(2026, 12, 23, 23, 59, 59))
	for _, field := range []string{"placed_at", "delivery_date"} {
		check(`{"field":"`+field+`","op":"today"}`, "A")
		check(`{"field":"`+field+`","op":"next_days","value":1}`, "ABC")
	}

	for _, bad := range []string{
		`{"field":"placed_at","op":"next_days"}`,
		`{"field":"placed_at","op":"next_days","value":0}`,
		`{"field":"placed_at","op":"next_days","value":-7}`,
		`{"field":"placed_at","op":"next_days","value":1.5}`,
		`{"field":"placed_at","op":"next_days","value":3651}`,
		`{"field":"placed_at","op":"next_days","value":"2026-12-24"}`,
		`{"field":"placed_at","op":"next_days","value":1,"value_to":2}`,
		`{"field":"placed_at","op":"today","value":"2026-12-24"}`,
		`{"field":"total","op":"next_days","value":7}`,
		`{"field":"items_count","op":"next_days","value":7}`,
		`{"field":"items_count","op":"today"}`,
		`{"field":"note","op":"past"}`,
		`{"field":"status","op":"upcoming"}`,
		`{"field":"is_priority","op":"today"}`,
	} {
		f.admin.Get("/admin/_rows/adv-orders?" + query(bad)).
			AssertStatus(422).
			AssertJSONPathWhere[[]any]("errors.rules", func(v []any) bool { return len(v) > 0 })
	}
}
