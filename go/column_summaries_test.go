package tinoleaf_test

// Column summaries (SummaryKind, ColumnSummaryValue, MoneyColumn/NumberColumn .Sum()/.Avg()/.Min()/.Max(),
// and Rows.Summaries, schema/v1 1.17):
// - Scoped strictly to Resource.Query(user) (two users with different branch scopes receive different totals).
// - Excludes soft-deleted rows in live view, respects ?trashed=with and ?trashed=only.
// - Narrows with ?tab=, ?q=, ?filter[...] and ?rules=.
// - Identical Rows.Summaries across paginated pages (page=1 and page=2 over 30 rows with per_page=10).
// - Scoped on _relations/{resource}/{key}/{relation}/_rows and _pages/{page}/_tables/{block}.
// - Omitted when total == 0 or when all matching values in a nullable column are NULL.
// - Boot rejects sensitive, hidden (json:"-"), primary-key, foreign-key, and TableWidget summary columns.

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"math"
	"net/url"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

const (
	sumAdminEmail = "sum-admin@example.vn"
	sumHCMEmail   = "sum-hcm@example.vn"
	sumHNEmail    = "sum-hn@example.vn"
)

type sumFixture struct {
	c              *laraveltest.Client
	admin, hcm, hn *laraveltest.Client
}

func newSummaryApp(t *testing.T) sumFixture {
	t.Helper()
	allow := func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
	deny := func(_ context.Context, _ *User) error { return auth.Allow(false) }

	orders := &tinoleaf.Resource[AdvOrder, User]{
		Slug:        "orders",
		Icon:        tinoschema.IconClipboard,
		Label:       "đơn hàng",
		PluralLabel: "Đơn hàng",
		SoftDelete:  func(o *AdvOrder) **time.Time { return &o.DeletedAt },
		Table: func(o *AdvOrder) *tinoleaf.Table {
			return tinoleaf.NewTable().
				PerPage(10).
				Tab(tinoleaf.NewAllTableTab[AdvOrder, User]("Tất cả")).
				Tab(
					tinoleaf.NewTableTab[AdvOrder, User]("pending", "Chờ xử lý").
						Query(func(q *model.Builder[AdvOrder], _ *User) *model.Builder[AdvOrder] {
							return q.Where("adv_orders.status", "=", "new")
						}),
				).
				Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã đơn").Searchable().Sortable()).
				Column(tinoleaf.NewTextColumn(&o.Status).Label("Trạng thái").Sortable()).
				Column(
					tinoleaf.NewMoneyColumn(&o.Total).
						Label("Tổng tiền").
						VND().
						Sortable().
						Sum().
						Avg().
						Min().
						Max(),
				).
				Column(
					tinoleaf.NewNumberColumn(&o.ItemsCount).
						Label("Số món").
						Suffix("món").
						Sortable().
						Sum().
						Avg(),
				).
				Filter(
					tinoleaf.NewSelectFilter(&o.Status).
						Label("Trạng thái").
						Option("new", "Chờ xử lý").
						Option("paid", "Đã thanh toán").
						Option("cancel", "Đã huỷ"),
				).
				AdvancedFilters().
				DefaultSort(&o.ID, tinoleaf.Asc)
		},
		Form: func(o *AdvOrder) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&o.Code).Label("Mã đơn").Required())
		},
		Query: func(_ context.Context, u *User) *model.Builder[AdvOrder] {
			switch u.Email {
			case sumHCMEmail:
				return model.Query[AdvOrder]().Where("adv_orders.branch", "=", "HCM")
			case sumHNEmail:
				return model.Query[AdvOrder]().Where("adv_orders.branch", "=", "HN")
			default:
				return model.Query[AdvOrder]()
			}
		},
		CanViewAny: allow,
		CanView:    func(*AdvOrder) auth.Ability[User] { return allow },
		CanCreate:  deny,
		CanUpdate:  func(*AdvOrder) auth.Ability[User] { return deny },
		CanDelete:  func(*AdvOrder) auth.Ability[User] { return deny },
	}

	customers := &tinoleaf.Resource[Category, User]{
		Slug:        "customers",
		Icon:        tinoschema.IconUsers,
		Label:       "khách hàng",
		PluralLabel: "Khách hàng",
		Table: func(cat *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&cat.Name).Label("Tên"))
		},
		Form: func(cat *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&cat.Name).Label("Tên").Required())
		},
		Infolist: func(cat *Category) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&cat.Name).Label("Tên"))
		},
		Relations: []tinoleaf.RelationOf[Category, User]{
			tinoleaf.NewHasMany[Category, AdvOrder, User]("orders", orders, func(o *AdvOrder) any {
				return &o.CustomerID
			}),
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: allow,
		CanView:    func(*Category) auth.Ability[User] { return allow },
		CanCreate:  deny,
		CanUpdate:  func(*Category) auth.Ability[User] { return deny },
		CanDelete:  func(*Category) auth.Ability[User] { return deny },
	}

	priorityPage := tinoleaf.NewCustomPage[User]("priority-ops", "Đơn ưu tiên").
		Icon(tinoschema.IconClipboard).
		CanAccess(allow).
		Table(
			tinoleaf.NewPageTable[AdvOrder, User]("priority-orders", "Đơn ưu tiên trong ca", orders).
				Narrow(func(q *model.Builder[AdvOrder], _ *User) *model.Builder[AdvOrder] {
					return q.Where("adv_orders.is_priority", "=", true)
				}).
				Table(func(o *AdvOrder) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã đơn")).
						Column(tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng").Sum().Avg())
				}),
		)

	panel := adminPanel().
		Resource(orders).
		Resource(customers).
		CustomPage(priorityPage)
	c := newApp(t, panel)

	return sumFixture{
		c:     c,
		admin: c.ActingAs(makeUser(t, c, sumAdminEmail, true, false)),
		hcm:   c.ActingAs(makeUser(t, c, sumHCMEmail, true, false)),
		hn:    c.ActingAs(makeUser(t, c, sumHNEmail, true, false)),
	}
}

func seedSumOrder(
	t *testing.T,
	c *laraveltest.Client,
	code, branch string,
	customerID *int64,
	status string,
	total *int64,
	itemsCount *int,
	priority, deleted bool,
) *AdvOrder {
	t.Helper()
	var delAt *time.Time
	if deleted {
		now := time.Now().UTC()
		delAt = &now
	}
	rec := &AdvOrder{
		Code:       code,
		Branch:     branch,
		CustomerID: customerID,
		Status:     status,
		Total:      total,
		ItemsCount: itemsCount,
		IsPriority: priority,
		PlacedAt:   time.Unix(1_700_000_000, 0).UTC(),
		DeletedAt:  delAt,
	}
	if err := model.Create(c.Context(), rec); err != nil {
		t.Fatalf("seedSumOrder(%s): %v", code, err)
	}
	return rec
}

func assertSummaryVal(t *testing.T, label string, got *float64, want float64) {
	t.Helper()
	if got == nil {
		t.Fatalf("%s: got nil, want %v", label, want)
	}
	if math.Abs(*got-want) > 1e-6 {
		t.Fatalf("%s: got %v, want %v", label, *got, want)
	}
}

func decodeRows(t *testing.T, body string) tinoschema.Rows {
	t.Helper()
	assertSchema(t, "Rows", body)
	var out tinoschema.Rows
	if err := json.Unmarshal([]byte(body), &out); err != nil {
		t.Fatalf("unmarshal Rows: %v\nbody: %s", err, body)
	}
	return out
}

func TestColumnSummariesAcrossPagesTabsAndRules(t *testing.T) {
	fx := newSummaryApp(t)

	schemaRes := fx.admin.Get("/admin/_schema?page=orders").AssertOK()
	assertSchema(t, "Page", schemaRes.Body)
	var page tinoschema.Page
	if err := json.Unmarshal([]byte(schemaRes.Body), &page); err != nil {
		t.Fatal(err)
	}
	var gotTotalSummaries, gotItemsSummaries []tinoschema.SummaryKind
	for _, col := range page.Table.Columns {
		switch mc := col.(type) {
		case tinoschema.MoneyColumn:
			if mc.Name == "total" {
				gotTotalSummaries = mc.Summaries
			}
		case tinoschema.NumberColumn:
			if mc.Name == "items_count" {
				gotItemsSummaries = mc.Summaries
			}
		}
	}
	if fmt.Sprint(gotTotalSummaries) != "[sum avg min max]" {
		t.Fatalf("total summaries = %v", gotTotalSummaries)
	}
	if fmt.Sprint(gotItemsSummaries) != "[sum avg]" {
		t.Fatalf("items_count summaries = %v", gotItemsSummaries)
	}

	// Seed 30 live orders: total = 100_000 * i (i = 1..30), items_count = i.
	for i := 1; i <= 30; i++ {
		branch := "HCM"
		if i > 18 {
			branch = "HN"
		}
		status := "new"
		if i > 12 {
			status = "paid"
		}
		tot := int64(i) * 100_000
		cnt := i
		seedSumOrder(t, fx.c, fmt.Sprintf("ORD-%03d", i), branch, nil, status, &tot, &cnt, i <= 5, false)
	}

	p1 := decodeRows(t, fx.admin.Get("/admin/_rows/orders?page=1&per_page=10").AssertOK().Body)
	p2 := decodeRows(t, fx.admin.Get("/admin/_rows/orders?page=2&per_page=10").AssertOK().Body)

	if p1.Total != 30 || len(p1.Data) != 10 || len(p2.Data) != 10 {
		t.Fatalf("unexpected page sizes: total=%d p1=%d p2=%d", p1.Total, len(p1.Data), len(p2.Data))
	}
	for label, rows := range map[string]tinoschema.Rows{"page1": p1, "page2": p2} {
		tot := rows.Summaries["total"]
		assertSummaryVal(t, label+".total.sum", tot.Sum, 46_500_000)
		assertSummaryVal(t, label+".total.avg", tot.Avg, 1_550_000)
		assertSummaryVal(t, label+".total.min", tot.Min, 100_000)
		assertSummaryVal(t, label+".total.max", tot.Max, 3_000_000)
		items := rows.Summaries["items_count"]
		assertSummaryVal(t, label+".items.sum", items.Sum, 465)
		assertSummaryVal(t, label+".items.avg", items.Avg, 15.5)
	}

	// Narrow with ?tab=pending (12 orders: i = 1..12, sum = 78).
	pending := decodeRows(t, fx.admin.Get("/admin/_rows/orders?tab=pending").AssertOK().Body)
	if pending.Total != 12 {
		t.Fatalf("pending total = %d, want 12", pending.Total)
	}
	assertSummaryVal(t, "pending.total.sum", pending.Summaries["total"].Sum, 7_800_000)
	assertSummaryVal(t, "pending.total.avg", pending.Summaries["total"].Avg, 650_000)
	assertSummaryVal(t, "pending.items.sum", pending.Summaries["items_count"].Sum, 78)
	assertSummaryVal(t, "pending.items.avg", pending.Summaries["items_count"].Avg, 6.5)

	// Narrow with ?rules= (total >= 2_500_000 => i = 25..30, 6 orders, sum = 165).
	rulesJSON := `{"match":"all","rules":[{"field":"total","op":"gte","value":2500000}]}`
	ruled := decodeRows(t, fx.admin.Get("/admin/_rows/orders?rules="+url.QueryEscape(rulesJSON)).AssertOK().Body)
	if ruled.Total != 6 {
		t.Fatalf("ruled total = %d, want 6", ruled.Total)
	}
	assertSummaryVal(t, "ruled.total.sum", ruled.Summaries["total"].Sum, 16_500_000)
	assertSummaryVal(t, "ruled.total.avg", ruled.Summaries["total"].Avg, 2_750_000)
	assertSummaryVal(t, "ruled.items.avg", ruled.Summaries["items_count"].Avg, 27.5)
}

func TestColumnSummariesSecurityScopesSoftDeletesRelationsCustomPageAndEmpty(t *testing.T) {
	fx := newSummaryApp(t)

	custA := &Category{Name: "Khách A"}
	custB := &Category{Name: "Khách B"}
	if err := model.Create(fx.c.Context(), custA); err != nil {
		t.Fatal(err)
	}
	if err := model.Create(fx.c.Context(), custB); err != nil {
		t.Fatal(err)
	}

	v200k, c2 := int64(200_000), 2
	v500k, c3 := int64(500_000), 3
	v9m, c90 := int64(9_000_000), 90
	v1100k, c4 := int64(1_100_000), 4

	seedSumOrder(t, fx.c, "HCM-1", "HCM", &custA.ID, "new", &v200k, &c2, true, false)
	seedSumOrder(t, fx.c, "HCM-2", "HCM", &custA.ID, "paid", &v500k, &c3, false, false)
	seedSumOrder(t, fx.c, "HCM-DEL", "HCM", &custA.ID, "new", &v9m, &c90, true, true)
	seedSumOrder(t, fx.c, "HN-1", "HN", &custB.ID, "paid", &v1100k, &c4, true, false)
	seedSumOrder(t, fx.c, "HN-NULL", "HN", &custB.ID, "new", nil, nil, false, false)

	// 1. HCM user sees ONLY HCM live orders (200k + 500k = 700k, avg 350k).
	hcmRows := decodeRows(t, fx.hcm.Get("/admin/_rows/orders").AssertOK().Body)
	if hcmRows.Total != 2 {
		t.Fatalf("hcm total = %d, want 2", hcmRows.Total)
	}
	assertSummaryVal(t, "hcm.total.sum", hcmRows.Summaries["total"].Sum, 700_000)
	assertSummaryVal(t, "hcm.total.avg", hcmRows.Summaries["total"].Avg, 350_000)
	assertSummaryVal(t, "hcm.items.avg", hcmRows.Summaries["items_count"].Avg, 2.5)

	// 2. HN user sees ONLY HN live orders (1_100_000 + NULL => sum 1_100_000, avg 1_100_000).
	hnRows := decodeRows(t, fx.hn.Get("/admin/_rows/orders").AssertOK().Body)
	if hnRows.Total != 2 {
		t.Fatalf("hn total = %d, want 2", hnRows.Total)
	}
	assertSummaryVal(t, "hn.total.sum", hnRows.Summaries["total"].Sum, 1_100_000)
	assertSummaryVal(t, "hn.total.avg", hnRows.Summaries["total"].Avg, 1_100_000)

	// 3. Soft deletes: ?trashed=only for HCM user shows only the trashed 9_000_000 order.
	trashedRows := decodeRows(t, fx.hcm.Get("/admin/_rows/orders?trashed=only").AssertOK().Body)
	if trashedRows.Total != 1 {
		t.Fatalf("trashed total = %d, want 1", trashedRows.Total)
	}
	assertSummaryVal(t, "trashed.total.sum", trashedRows.Summaries["total"].Sum, 9_000_000)

	// 4. Relation manager (_relations/customers/{id}/orders/_rows) scoped to custA.
	relRows := decodeRows(t, fx.admin.Get(fmt.Sprintf("/admin/_relations/customers/%d/orders/_rows", custA.ID)).AssertOK().Body)
	if relRows.Total != 2 {
		t.Fatalf("rel total = %d, want 2", relRows.Total)
	}
	assertSummaryVal(t, "rel.total.sum", relRows.Summaries["total"].Sum, 700_000)

	// 5. Custom page table block (_pages/priority-ops/_tables/priority-orders) respects both narrow and Query(user).
	cpAdmin := decodeRows(t, fx.admin.Get("/admin/_pages/priority-ops/_tables/priority-orders").AssertOK().Body)
	if cpAdmin.Total != 2 {
		t.Fatalf("cpAdmin total = %d, want 2", cpAdmin.Total)
	}
	assertSummaryVal(t, "cpAdmin.total.sum", cpAdmin.Summaries["total"].Sum, 1_300_000)
	assertSummaryVal(t, "cpAdmin.total.avg", cpAdmin.Summaries["total"].Avg, 650_000)

	cpHCM := decodeRows(t, fx.hcm.Get("/admin/_pages/priority-ops/_tables/priority-orders").AssertOK().Body)
	if cpHCM.Total != 1 {
		t.Fatalf("cpHCM total = %d, want 1", cpHCM.Total)
	}
	assertSummaryVal(t, "cpHCM.total.sum", cpHCM.Summaries["total"].Sum, 200_000)

	// 6. Empty result (total == 0) omits summaries completely.
	emptyBody := fx.admin.Get("/admin/_rows/orders?q=KHONG-TON-TAI-999").AssertOK().Body
	emptyRows := decodeRows(t, emptyBody)
	if emptyRows.Total != 0 || emptyRows.Summaries != nil || strings.Contains(emptyBody, `"summaries"`) {
		t.Fatalf("expected omitted summaries when total == 0, got body: %s", emptyBody)
	}

	// 7. All-NULL column values omit summaries rather than emitting fake 0.
	nullBody := fx.admin.Get("/admin/_rows/orders?q=HN-NULL").AssertOK().Body
	nullRows := decodeRows(t, nullBody)
	if nullRows.Total != 1 || nullRows.Summaries != nil || strings.Contains(nullBody, `"summaries"`) {
		t.Fatalf("expected omitted summaries when all matching cells are NULL, got body: %s", nullBody)
	}
}

func TestColumnSummariesBootChecks(t *testing.T) {
	type sensitiveOrder struct {
		ID         int64  `json:"id"`
		Code       string `json:"code"`
		CustomerID *int64 `json:"customer_id"`
		SecretPin  int    `json:"secret_pin"`
		Salary     int64  `json:"salary"`
		HiddenCost int64  `json:"-"`
		Total      int64  `json:"total"`
	}

	makeRes := func(colFn func(o *sensitiveOrder) tinoleaf.Column) *tinoleaf.Resource[sensitiveOrder, User] {
		return &tinoleaf.Resource[sensitiveOrder, User]{
			Slug:        "bad-orders",
			Icon:        tinoschema.IconClipboard,
			Label:       "đơn",
			PluralLabel: "Đơn",
			Table: func(o *sensitiveOrder) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã")).
					Column(colFn(o))
			},
			Query:      func(context.Context, *User) *model.Builder[sensitiveOrder] { return model.Query[sensitiveOrder]() },
			CanViewAny: viewPanel,
			CanView:    func(*sensitiveOrder) auth.Ability[User] { return viewPanel },
			CanCreate:  viewPanel,
			CanUpdate:  func(*sensitiveOrder) auth.Ability[User] { return viewPanel },
			CanDelete:  func(*sensitiveOrder) auth.Ability[User] { return viewPanel },
		}
	}

	cases := []struct {
		name  string
		panel *tinoleaf.Panel[User]
	}{
		{
			name: "credential column",
			panel: tinoleaf.NewPanel[User]("admin").Access(viewPanel).Resource(
				makeRes(func(o *sensitiveOrder) tinoleaf.Column { return tinoleaf.NewNumberColumn(&o.SecretPin).Sum() }),
			),
		},
		{
			name: "sensitive money column",
			panel: tinoleaf.NewPanel[User]("admin").Access(viewPanel).Resource(
				makeRes(func(o *sensitiveOrder) tinoleaf.Column { return tinoleaf.NewMoneyColumn(&o.Salary).Sum() }),
			),
		},
		{
			name: "json hidden column",
			panel: tinoleaf.NewPanel[User]("admin").Access(viewPanel).Resource(
				makeRes(func(o *sensitiveOrder) tinoleaf.Column { return tinoleaf.NewMoneyColumn(&o.HiddenCost).Sum() }),
			),
		},
		{
			name: "primary key column",
			panel: tinoleaf.NewPanel[User]("admin").Access(viewPanel).Resource(
				makeRes(func(o *sensitiveOrder) tinoleaf.Column { return tinoleaf.NewNumberColumn(&o.ID).Max() }),
			),
		},
		{
			name: "foreign key column",
			panel: tinoleaf.NewPanel[User]("admin").Access(viewPanel).Resource(
				makeRes(func(o *sensitiveOrder) tinoleaf.Column { return tinoleaf.NewNumberColumn(&o.CustomerID).Min() }),
			),
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := bootError(tc.panel)
			if err == nil || !strings.Contains(err.Error(), "summaries") {
				t.Fatalf("expected boot error mentioning summaries, got: %v", err)
			}
		})
	}

	goodRes := makeRes(func(o *sensitiveOrder) tinoleaf.Column { return tinoleaf.NewMoneyColumn(&o.Total).Sum() })
	widgetPanel := tinoleaf.NewPanel[User]("admin").
		Access(viewPanel).
		Resource(goodRes).
		Widget(
			tinoleaf.NewTableWidget("latest", goodRes, 5, func(o *sensitiveOrder) []tinoleaf.Column {
				return []tinoleaf.Column{tinoleaf.NewMoneyColumn(&o.Total).Sum()}
			}).Title("Mới nhất"),
		)
	if err := bootError(widgetPanel); err == nil || !strings.Contains(err.Error(), "summaries") {
		t.Fatalf("expected TableWidget summary boot error, got: %v", err)
	}
}
