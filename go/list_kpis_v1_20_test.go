package tinoleaf_test

// Fixed business KPI strip and collapsed detail charts above a resource list table
// (ListKPIs, Page.list_kpis, GET {path}/_list-kpis/{resource}, schema/v1 1.20):
// - Backward compat: resource without ListKPIs omits list_kpis in _schema and answers 404 on /_list-kpis.
// - Authorization order: 401 -> 403 panel -> 404 -> 403 !CanViewAny on both /_list-kpis and /_widgets/{chart_id}
//   (automatically wrapping resource CanViewAny even when ChartWidget omits .CanView).
// - Per-tile & whole-batch error isolation -> always 200 ListKPIsData with error: true and no leaked SQL text.
// - Panel.Check rejects invalid configurations (0/>6 items, dup/bad id, bad currency, missing loader,
//   unknown/is_all filter_tab, >2 charts, duplicate widget id across dashboard/resources).
// - SQL count via QueryListener: _schema runs 0 queries on adv_orders; /_list-kpis with LoadBatch adds
//   exactly 1 SQL query; collapsed detail charts run 0 SQL queries until requested.
// - Multi-DB (SQLite, PostgreSQL 18, MySQL 8.4): empty table returns 0 (never NULL), soft-deleted rows
//   excluded, and two users with different Query(user) branch scopes get distinct numbers matching _rows?tab=.

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/mysql"
	"go.laravel.com/db/postgres"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/inertia"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/web"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/internal/schematest"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

const (
	kpiAdminEmail      = "kpi-admin@example.vn"
	kpiHCMEmail        = "kpi-hcm@example.vn"
	kpiHNEmail         = "kpi-hn@example.vn"
	kpiRestrictedEmail = "kpi-restricted@example.vn"
	kpiCustomerEmail   = "kpi-customer@example.vn"
)

type testKPICell struct {
	val float64
}

func (c *testKPICell) Scan(src any) error {
	if src == nil {
		c.val = 0
		return nil
	}
	switch v := src.(type) {
	case float64:
		c.val = v
	case float32:
		c.val = float64(v)
	case int64:
		c.val = float64(v)
	case int32:
		c.val = float64(v)
	case int:
		c.val = float64(v)
	case uint64:
		c.val = float64(v)
	case []byte:
		f, err := strconv.ParseFloat(strings.TrimSpace(string(v)), 64)
		if err != nil {
			return err
		}
		c.val = f
	case string:
		f, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
		if err != nil {
			return err
		}
		c.val = f
	default:
		return fmt.Errorf("testKPICell: unsupported type %T", src)
	}
	return nil
}

type kpiFixture struct {
	c                                    *laraveltest.Client
	admin, hcm, hn, restricted, customer *laraveltest.Client
	orderSQLCount                        *atomic.Int64
	reportedCount                        *atomic.Int64
}

func newListKPIsApp(t *testing.T) kpiFixture {
	t.Helper()
	allowOrders := func(_ context.Context, u *User) error {
		return auth.Allow(u.IsAdmin && u.Email != kpiRestrictedEmail)
	}
	allowAdmin := func(_ context.Context, u *User) error {
		return auth.Allow(u.Email == kpiAdminEmail)
	}
	deny := func(_ context.Context, _ *User) error { return auth.Allow(false) }

	orderQuery := func(_ context.Context, u *User) *model.Builder[AdvOrder] {
		switch u.Email {
		case kpiHCMEmail:
			return model.Query[AdvOrder]().Where("adv_orders.branch", "=", "HCM")
		case kpiHNEmail:
			return model.Query[AdvOrder]().Where("adv_orders.branch", "=", "HN")
		default:
			return model.Query[AdvOrder]()
		}
	}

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
				Tab(
					tinoleaf.NewTableTab[AdvOrder, User]("shipping", "Đang giao").
						Query(func(q *model.Builder[AdvOrder], _ *User) *model.Builder[AdvOrder] {
							return q.Where("adv_orders.status", "=", "ship")
						}),
				).
				Tab(
					tinoleaf.NewTableTab[AdvOrder, User]("cancelled", "Đã huỷ").
						Query(func(q *model.Builder[AdvOrder], _ *User) *model.Builder[AdvOrder] {
							return q.Where("adv_orders.status", "=", "cancel")
						}),
				).
				Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã đơn").Searchable().Sortable()).
				Column(tinoleaf.NewTextColumn(&o.Status).Label("Trạng thái").Sortable()).
				Column(tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng tiền").VND().Sortable()).
				DefaultSort(&o.ID, tinoleaf.Asc)
		},
		Form: func(o *AdvOrder) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&o.Code).Label("Mã đơn").Required())
		},
		Query:      orderQuery,
		CanViewAny: allowOrders,
		CanView:    func(*AdvOrder) auth.Ability[User] { return allowOrders },
		CanCreate:  deny,
		CanUpdate:  func(*AdvOrder) auth.Ability[User] { return deny },
		CanDelete:  func(*AdvOrder) auth.Ability[User] { return deny },
		ListKPIs: func() *tinoleaf.ListKPIs[User] {
			return tinoleaf.NewListKPIs[User]().
				KPI(
					tinoleaf.NewNumberKPI[User]("pending", "Chờ xử lý").
						Icon(tinoschema.IconClock).
						Color(tinoschema.ColorWarning).
						FilterTab("pending"),
					tinoleaf.NewNumberKPI[User]("shipping", "Đang giao").
						Icon(tinoschema.IconSend).
						Color(tinoschema.ColorInfo).
						FilterTab("shipping"),
					tinoleaf.NewMoneyKPI[User]("paid-revenue", "Doanh thu đã thanh toán", "VND").
						Icon(tinoschema.IconCoins).
						Color(tinoschema.ColorSuccess),
					tinoleaf.NewNumberKPI[User]("cancelled", "Đã huỷ").
						Icon(tinoschema.IconWarning).
						Color(tinoschema.ColorNeutral).
						FilterTab("cancelled"),
				).
				LoadBatch(func(ctx context.Context, w tinoleaf.WidgetContext[User]) ([]tinoleaf.ListKPIResult, error) {
					sub := orderQuery(ctx, w.User).WhereNull("deleted_at").Reorder().Select("status", "total")
					var agg struct {
						Pending     testKPICell `db:"pending"`
						Shipping    testKPICell `db:"shipping"`
						PaidRevenue testKPICell `db:"paid_revenue"`
						Cancelled   testKPICell `db:"cancelled"`
					}
					err := db.TableSub(sub, "_tl_kpi").
						SelectRaw(
							"COUNT(CASE WHEN status = 'new' THEN 1 END) AS pending, "+
								"COUNT(CASE WHEN status = 'ship' THEN 1 END) AS shipping, "+
								"COALESCE(SUM(CASE WHEN status = 'paid' THEN total ELSE 0 END), 0) AS paid_revenue, "+
								"COUNT(CASE WHEN status = 'cancel' THEN 1 END) AS cancelled",
						).
						FirstInto(ctx, &agg)
					if err != nil && !db.IsNotFound(err) {
						return nil, err
					}
					return []tinoleaf.ListKPIResult{
						{ID: "pending", Value: tinoleaf.KPIVal(agg.Pending.val)},
						{ID: "shipping", Value: tinoleaf.KPIVal(agg.Shipping.val)},
						{ID: "paid-revenue", Value: tinoleaf.KPIVal(agg.PaidRevenue.val)},
						{ID: "cancelled", Value: tinoleaf.KPIVal(agg.Cancelled.val)},
					}, nil
				}).
				// Deliberately omits CanView to verify automatic resource CanViewAny enforcement.
				Chart(
					tinoleaf.NewChartWidget[User]("orders-list-trend", "Xu hướng đơn hàng").
						Line().
						Number().
						Ranges(
							tinoleaf.ChartRange{Key: "7d", Label: "7 ngày"},
							tinoleaf.ChartRange{Key: "14d", Label: "14 ngày"},
						).
						DefaultRange("14d").
						Load(func(w tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
							cnt, err := orderQuery(w, w.User).WhereNull("deleted_at").Count(w)
							if err != nil {
								return tinoleaf.ChartData{}, err
							}
							return tinoleaf.NewChartData([]string{"Hôm nay"}).
								Series(tinoleaf.NewChartSeries("Số đơn", []float64{float64(cnt)})), nil
						}),
					tinoleaf.NewChartWidget[User]("orders-admin-chart", "Chi tiết quản trị").
						Bar().
						Number().
						CanView(allowAdmin).
						Load(func(_ tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
							return tinoleaf.NewChartData([]string{"T1"}).
								Series(tinoleaf.NewChartSeries("A", []float64{1})), nil
						}),
				).
				ChartsLabel("Xem biểu đồ đơn hàng")
		},
	}

	categories := &tinoleaf.Resource[Category, User]{
		Slug:        "categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(cat *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&cat.Name).Label("Tên"))
		},
		Form: func(cat *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&cat.Name).Label("Tên").Required())
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: viewPanel,
		CanView:    func(*Category) auth.Ability[User] { return viewPanel },
		CanCreate:  deny,
		CanUpdate:  func(*Category) auth.Ability[User] { return deny },
		CanDelete:  func(*Category) auth.Ability[User] { return deny },
	}

	faulty := &tinoleaf.Resource[Product, User]{
		Slug:        "faulty",
		Icon:        tinoschema.IconCube,
		Label:       "mục",
		PluralLabel: "Mục lỗi",
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên"))
		},
		Form: func(p *Product) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required())
		},
		Query:      func(context.Context, *User) *model.Builder[Product] { return model.Query[Product]() },
		CanViewAny: allowAdmin,
		CanView:    func(*Product) auth.Ability[User] { return allowAdmin },
		CanCreate:  deny,
		CanUpdate:  func(*Product) auth.Ability[User] { return deny },
		CanDelete:  func(*Product) auth.Ability[User] { return deny },
		ListKPIs: func() *tinoleaf.ListKPIs[User] {
			return tinoleaf.NewListKPIs[User]().KPI(
				tinoleaf.NewNumberKPI[User]("ok-tile", "Bình thường").
					Load(func(context.Context, tinoleaf.WidgetContext[User]) (tinoleaf.ListKPIValue, error) {
						return tinoleaf.KPIVal(7).WithNote("Hôm nay: +2"), nil
					}),
				tinoleaf.NewNumberKPI[User]("err-tile", "Lỗi SQL").
					Load(func(context.Context, tinoleaf.WidgetContext[User]) (tinoleaf.ListKPIValue, error) {
						return tinoleaf.ListKPIValue{}, errors.New("SELECT secret_col FROM private_table failed")
					}),
				tinoleaf.NewPercentKPI[User]("nan-tile", "Chia không").
					Decimals(1).
					Load(func(context.Context, tinoleaf.WidgetContext[User]) (tinoleaf.ListKPIValue, error) {
						return tinoleaf.KPIVal(math.NaN()), nil
					}),
				tinoleaf.NewNumberKPI[User]("inf-tile", "Vô cực").
					Load(func(context.Context, tinoleaf.WidgetContext[User]) (tinoleaf.ListKPIValue, error) {
						return tinoleaf.KPIVal(math.Inf(1)), nil
					}),
				tinoleaf.NewNumberKPI[User]("empty-note-tile", "Ghi chú rỗng").
					Load(func(context.Context, tinoleaf.WidgetContext[User]) (tinoleaf.ListKPIValue, error) {
						return tinoleaf.KPIVal(42).WithNote(""), nil
					}),
			)
		},
	}

	type batchFailModel struct {
		ID   int64  `json:"id"`
		Name string `json:"name"`
	}
	batchFail := &tinoleaf.Resource[batchFailModel, User]{
		Slug:        "batch-fail",
		Icon:        tinoschema.IconTag,
		Label:       "nhãn",
		PluralLabel: "Nhãn",
		Table: func(m *batchFailModel) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Name).Label("Tên"))
		},
		Form: func(m *batchFailModel) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&m.Name).Label("Tên").Required())
		},
		Query:      func(context.Context, *User) *model.Builder[batchFailModel] { return model.Query[batchFailModel]() },
		CanViewAny: allowAdmin,
		CanView:    func(*batchFailModel) auth.Ability[User] { return allowAdmin },
		CanCreate:  deny,
		CanUpdate:  func(*batchFailModel) auth.Ability[User] { return deny },
		CanDelete:  func(*batchFailModel) auth.Ability[User] { return deny },
		ListKPIs: func() *tinoleaf.ListKPIs[User] {
			return tinoleaf.NewListKPIs[User]().
				KPI(
					tinoleaf.NewNumberKPI[User]("first", "Ô một"),
					tinoleaf.NewNumberKPI[User]("second", "Ô hai"),
				).
				LoadBatch(func(context.Context, tinoleaf.WidgetContext[User]) ([]tinoleaf.ListKPIResult, error) {
					return nil, errors.New("connection lost to secret_db_host:5432")
				})
		},
	}

	panel := adminPanel().
		Resource(orders).
		Resource(categories).
		Resource(faulty).
		Resource(batchFail)

	orderSQLCount := &atomic.Int64{}
	reportedCount := &atomic.Int64{}
	c := laraveltest.New(t, laravel.Options{
		Drivers:    []db.Driver{sqlite.Driver, postgres.Driver, mysql.Driver},
		Migrations: migrations,
		Packages:   []laravel.Package{tinoleaf.New(panel)},
		Errors: web.Errors{
			Report: func(_ context.Context, _ error) {
				reportedCount.Add(1)
			},
		},
		QueryListener: func(_ context.Context, q db.ExecutedQuery) {
			if strings.Contains(strings.ToLower(q.SQL), "adv_orders") {
				orderSQLCount.Add(1)
			}
		},
		Middleware: func(m *laravel.Middleware, _ *config.Config) {
			m.Web.Append(auth.Session[User]{}, inertia.Middleware{})
		},
	}, laraveltest.Env(map[string]string{
		"DATABASE_URL":  testDatabaseURL(),
		"BCRYPT_ROUNDS": "4",
		"CACHE_STORE":   "database",
	}), laraveltest.RefreshDatabase, laraveltest.FakeDisk("local"))

	return kpiFixture{
		c:             c,
		admin:         c.ActingAs(makeUser(t, c, kpiAdminEmail, true, false)),
		hcm:           c.ActingAs(makeUser(t, c, kpiHCMEmail, true, false)),
		hn:            c.ActingAs(makeUser(t, c, kpiHNEmail, true, false)),
		restricted:    c.ActingAs(makeUser(t, c, kpiRestrictedEmail, true, false)),
		customer:      c.ActingAs(makeUser(t, c, kpiCustomerEmail, false, false)),
		orderSQLCount: orderSQLCount,
		reportedCount: reportedCount,
	}
}

func TestListKPIsBackwardCompatAndAuthOrder(t *testing.T) {
	f := newListKPIsApp(t)

	// Resource without ListKPIs omits list_kpis in _schema and answers 404 on /_list-kpis.
	catSchema := []byte(f.admin.Get("/admin/_schema?page=categories").AssertOK().Body)
	schematest.Assert(t, "Page", catSchema)
	var catPage map[string]any
	if err := json.Unmarshal(catSchema, &catPage); err != nil {
		t.Fatal(err)
	}
	if _, ok := catPage["list_kpis"]; ok {
		t.Fatalf("categories page unexpectedly emitted list_kpis: %s", catSchema)
	}
	f.admin.Get("/admin/_list-kpis/categories").AssertStatus(404)

	// Authorization order on /_list-kpis/{resource}: 401 -> 403 panel -> 404 -> 403 !CanViewAny.
	f.c.Get("/admin/_list-kpis/orders").AssertStatus(401)
	f.customer.Get("/admin/_list-kpis/orders").AssertStatus(403)
	f.admin.Get("/admin/_list-kpis/unknown").AssertStatus(404)
	f.restricted.Get("/admin/_list-kpis/orders").AssertStatus(403)

	// Authorization order on detail ChartWidget (`orders-list-trend` omitted .CanView):
	// 401 -> 403 panel -> 403 !R.CanViewAny (before ?range= 422!).
	f.c.Get("/admin/_widgets/orders-list-trend").AssertStatus(401)
	f.customer.Get("/admin/_widgets/orders-list-trend").AssertStatus(403)
	f.restricted.Get("/admin/_widgets/orders-list-trend?range=bogus").AssertStatus(403)
	f.admin.Get("/admin/_widgets/orders-list-trend?range=bogus").AssertStatus(422)
	f.hcm.Get("/admin/_widgets/orders-admin-chart").AssertStatus(403)

	// _schema?page=orders: admin sees 2 charts; hcm sees only orders-list-trend.
	var adminPage, hcmPage tinoschema.Page
	adminBody := []byte(f.admin.Get("/admin/_schema?page=orders").AssertOK().Body)
	schematest.Assert(t, "Page", adminBody)
	if err := json.Unmarshal(adminBody, &adminPage); err != nil {
		t.Fatal(err)
	}
	if adminPage.ListKPIs == nil || len(adminPage.ListKPIs.Charts) != 2 {
		t.Fatalf("admin charts = %#v, want 2", adminPage.ListKPIs)
	}
	hcmBody := []byte(f.hcm.Get("/admin/_schema?page=orders").AssertOK().Body)
	schematest.Assert(t, "Page", hcmBody)
	if err := json.Unmarshal(hcmBody, &hcmPage); err != nil {
		t.Fatal(err)
	}
	if hcmPage.ListKPIs == nil || len(hcmPage.ListKPIs.Charts) != 1 || hcmPage.ListKPIs.Charts[0].ID != "orders-list-trend" {
		t.Fatalf("hcm charts = %#v, want [orders-list-trend]", hcmPage.ListKPIs)
	}
}

func TestListKPIsErrorIsolation(t *testing.T) {
	f := newListKPIsApp(t)

	// Per-tile errors -> 200 with isolated error: true, reported once per failed tile, and no leaked SQL.
	f.reportedCount.Store(0)
	body := []byte(f.admin.Get("/admin/_list-kpis/faulty").AssertOK().Body)
	if got := f.reportedCount.Load(); got != 3 {
		t.Fatalf("faulty reported %d errors, want 3", got)
	}
	schematest.Assert(t, "ListKpisData", body)
	if strings.Contains(string(body), "secret_col") || strings.Contains(string(body), "private_table") {
		t.Fatalf("leaked internal error in JSON: %s", body)
	}
	var data tinoschema.ListKPIsData
	if err := json.Unmarshal(body, &data); err != nil {
		t.Fatal(err)
	}
	if len(data.Items) != 5 {
		t.Fatalf("got %d items, want 5", len(data.Items))
	}
	if data.Items[0].ID != "ok-tile" || data.Items[0].Value == nil || *data.Items[0].Value != 7 || data.Items[0].Note != "Hôm nay: +2" || data.Items[0].Error {
		t.Fatalf("item 0 = %+v", data.Items[0])
	}
	for _, idx := range []int{1, 2, 3} {
		if !data.Items[idx].Error || data.Items[idx].Value != nil {
			t.Fatalf("item %d should be error:true, got %+v", idx, data.Items[idx])
		}
	}
	if data.Items[4].ID != "empty-note-tile" || data.Items[4].Value == nil || *data.Items[4].Value != 42 || data.Items[4].Note != "" {
		t.Fatalf("item 4 = %+v", data.Items[4])
	}

	// Whole-batch failure -> always 200 with all tiles error: true, reported exactly once, and no leaked DB host.
	f.reportedCount.Store(0)
	batchBody := []byte(f.admin.Get("/admin/_list-kpis/batch-fail").AssertOK().Body)
	if got := f.reportedCount.Load(); got != 1 {
		t.Fatalf("batch-fail reported %d errors, want 1", got)
	}
	schematest.Assert(t, "ListKpisData", batchBody)
	if strings.Contains(string(batchBody), "secret_db_host") {
		t.Fatalf("leaked batch error in JSON: %s", batchBody)
	}
	var batchData tinoschema.ListKPIsData
	if err := json.Unmarshal(batchBody, &batchData); err != nil {
		t.Fatal(err)
	}
	if len(batchData.Items) != 2 || !batchData.Items[0].Error || !batchData.Items[1].Error {
		t.Fatalf("batchData = %+v, want both error:true", batchData)
	}
}

func TestListKPIsEmptyScopingTrashAndSQLCount(t *testing.T) {
	f := newListKPIsApp(t)

	// 1) Empty table returns 0 for every tile (never NULL) on SQLite, PG 18, and MySQL 8.4.
	emptyBody := []byte(f.admin.Get("/admin/_list-kpis/orders").AssertOK().Body)
	schematest.Assert(t, "ListKpisData", emptyBody)
	var emptyData tinoschema.ListKPIsData
	if err := json.Unmarshal(emptyBody, &emptyData); err != nil {
		t.Fatal(err)
	}
	for _, item := range emptyData.Items {
		if item.Error || item.Value == nil || *item.Value != 0 {
			t.Fatalf("empty table tile %s = %+v, want value 0", item.ID, item)
		}
	}

	// 2) Seed two branches + soft-deleted rows.
	i64 := func(v int64) *int64 { return &v }
	cnt1 := 1
	seedSumOrder(t, f.c, "HCM-1", "HCM", nil, "new", i64(100_000), &cnt1, false, false)
	seedSumOrder(t, f.c, "HCM-2", "HCM", nil, "new", i64(200_000), &cnt1, false, false)
	seedSumOrder(t, f.c, "HCM-3", "HCM", nil, "ship", i64(300_000), &cnt1, false, false)
	seedSumOrder(t, f.c, "HCM-4", "HCM", nil, "paid", i64(500_000), &cnt1, false, false)
	seedSumOrder(t, f.c, "HCM-5", "HCM", nil, "paid", i64(750_000), &cnt1, false, false)
	seedSumOrder(t, f.c, "HCM-6", "HCM", nil, "cancel", i64(90_000), &cnt1, false, false)
	seedSumOrder(t, f.c, "HCM-DEL-1", "HCM", nil, "new", i64(999_000), &cnt1, false, true)
	seedSumOrder(t, f.c, "HCM-DEL-2", "HCM", nil, "paid", i64(8_888_000), &cnt1, false, true)

	seedSumOrder(t, f.c, "HN-1", "HN", nil, "new", i64(150_000), &cnt1, false, false)
	seedSumOrder(t, f.c, "HN-2", "HN", nil, "paid", i64(400_000), &cnt1, false, false)
	seedSumOrder(t, f.c, "HN-DEL-1", "HN", nil, "paid", i64(7_777_000), &cnt1, false, true)

	// 3) SQL count: _schema executes 0 queries on adv_orders; /_list-kpis executes exactly 1.
	f.orderSQLCount.Store(0)
	f.hcm.Get("/admin/_schema?page=orders").AssertOK()
	if got := f.orderSQLCount.Load(); got != 0 {
		t.Fatalf("_schema ran %d adv_orders SQL queries, want 0", got)
	}

	f.orderSQLCount.Store(0)
	hcmBody := []byte(f.hcm.Get("/admin/_list-kpis/orders").AssertOK().Body)
	if got := f.orderSQLCount.Load(); got != 1 {
		t.Fatalf("/_list-kpis/orders with LoadBatch ran %d adv_orders SQL queries, want 1", got)
	}
	schematest.Assert(t, "ListKpisData", hcmBody)
	assertKPIValues(t, hcmBody, map[string]float64{
		"pending":      2,
		"shipping":     1,
		"paid-revenue": 1_250_000,
		"cancelled":    1,
	})

	// 4) HN user gets distinct numbers matching their scope.
	hnBody := []byte(f.hn.Get("/admin/_list-kpis/orders").AssertOK().Body)
	assertKPIValues(t, hnBody, map[string]float64{
		"pending":      1,
		"shipping":     0,
		"paid-revenue": 400_000,
		"cancelled":    0,
	})

	// 5) Tile counts match exact row counts from _rows/orders?tab=pending for each user.
	for _, tc := range []struct {
		name   string
		client *laraveltest.Client
		want   int
	}{
		{"hcm", f.hcm, 2},
		{"hn", f.hn, 1},
		{"admin", f.admin, 3},
	} {
		var rows struct {
			Total int `json:"total"`
		}
		if err := json.Unmarshal([]byte(tc.client.Get("/admin/_rows/orders?tab=pending").AssertOK().Body), &rows); err != nil {
			t.Fatal(err)
		}
		if rows.Total != tc.want {
			t.Fatalf("%s _rows?tab=pending total = %d, want %d", tc.name, rows.Total, tc.want)
		}
	}

	// 6) Expanding chart calls _widgets/orders-list-trend and runs 1 scoped SQL query.
	f.orderSQLCount.Store(0)
	chartBody := []byte(f.hn.Get("/admin/_widgets/orders-list-trend").AssertOK().Body)
	schematest.Assert(t, "ChartWidgetData", chartBody)
	if got := f.orderSQLCount.Load(); got != 1 {
		t.Fatalf("_widgets/orders-list-trend ran %d adv_orders queries, want 1", got)
	}
	var chart tinoschema.ChartWidgetData
	if err := json.Unmarshal(chartBody, &chart); err != nil {
		t.Fatal(err)
	}
	if len(chart.Series) != 1 || len(chart.Series[0].Values) != 1 || chart.Series[0].Values[0] != 2 {
		t.Fatalf("hn chart = %+v, want [2]", chart)
	}
}

func assertKPIValues(t *testing.T, body []byte, want map[string]float64) {
	t.Helper()
	var data tinoschema.ListKPIsData
	if err := json.Unmarshal(body, &data); err != nil {
		t.Fatal(err)
	}
	if len(data.Items) != len(want) {
		t.Fatalf("got %d KPI items, want %d: %s", len(data.Items), len(want), body)
	}
	for _, item := range data.Items {
		expected, ok := want[item.ID]
		if !ok {
			t.Fatalf("unexpected KPI id %q", item.ID)
		}
		if item.Error || item.Value == nil || *item.Value != expected {
			t.Fatalf("KPI %q = %+v, want %v", item.ID, item, expected)
		}
	}
}

func TestPanelCheckRejectsInvalidListKPIs(t *testing.T) {
	allow := func(_ context.Context, _ *User) error { return auth.Allow(true) }
	noop := func(context.Context, tinoleaf.WidgetContext[User]) (tinoleaf.ListKPIValue, error) {
		return tinoleaf.KPIVal(0), nil
	}
	noopChart := func(id string) *tinoleaf.ChartWidget[User] {
		return tinoleaf.NewChartWidget[User](id, "Biểu đồ").
			Load(func(tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
				return tinoleaf.NewChartData([]string{"A"}).Series(tinoleaf.NewChartSeries("S", []float64{1})), nil
			})
	}
	checkPanelWith := func(kpis *tinoleaf.ListKPIs[User], extraWidgets ...tinoleaf.Widget[User]) error {
		res := &tinoleaf.Resource[AdvOrder, User]{
			Slug:        "orders",
			Icon:        tinoschema.IconClipboard,
			Label:       "đơn hàng",
			PluralLabel: "Đơn hàng",
			Table: func(o *AdvOrder) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Tab(tinoleaf.NewAllTableTab[AdvOrder, User]("Tất cả")).
					Tab(
						tinoleaf.NewTableTab[AdvOrder, User]("pending", "Chờ xử lý").
							Query(func(q *model.Builder[AdvOrder], _ *User) *model.Builder[AdvOrder] {
								return q.Where("adv_orders.status", "=", "new")
							}),
					).
					Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã"))
			},
			Form: func(o *AdvOrder) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&o.Code))
			},
			Query:      func(context.Context, *User) *model.Builder[AdvOrder] { return model.Query[AdvOrder]() },
			CanViewAny: allow,
			CanView:    func(*AdvOrder) auth.Ability[User] { return allow },
			CanCreate:  allow,
			CanUpdate:  func(*AdvOrder) auth.Ability[User] { return allow },
			CanDelete:  func(*AdvOrder) auth.Ability[User] { return allow },
			ListKPIs:   func() *tinoleaf.ListKPIs[User] { return kpis },
		}
		p := adminPanel().Resource(res)
		for _, w := range extraWidgets {
			p.Widget(w)
		}
		return bootError(p)
	}

	cases := []struct {
		name    string
		kpis    *tinoleaf.ListKPIs[User]
		widgets []tinoleaf.Widget[User]
		wantErr string
	}{
		{"empty", tinoleaf.NewListKPIs[User](), nil, "1 to 6"},
		{
			"too many items",
			tinoleaf.NewListKPIs[User]().KPI(
				tinoleaf.NewNumberKPI[User]("a", "A").Load(noop),
				tinoleaf.NewNumberKPI[User]("b", "B").Load(noop),
				tinoleaf.NewNumberKPI[User]("c", "C").Load(noop),
				tinoleaf.NewNumberKPI[User]("d", "D").Load(noop),
				tinoleaf.NewNumberKPI[User]("e", "E").Load(noop),
				tinoleaf.NewNumberKPI[User]("f", "F").Load(noop),
				tinoleaf.NewNumberKPI[User]("g", "G").Load(noop),
			),
			nil,
			"1 to 6",
		},
		{
			"duplicate id",
			tinoleaf.NewListKPIs[User]().KPI(
				tinoleaf.NewNumberKPI[User]("dup", "A").Load(noop),
				tinoleaf.NewNumberKPI[User]("dup", "B").Load(noop),
			),
			nil,
			"duplicate",
		},
		{
			"missing loader",
			tinoleaf.NewListKPIs[User]().KPI(tinoleaf.NewNumberKPI[User]("a", "A")),
			nil,
			"Load",
		},
		{
			"bad currency",
			tinoleaf.NewListKPIs[User]().KPI(tinoleaf.NewMoneyKPI[User]("rev", "Rev", "vnd").Load(noop)),
			nil,
			"ISO 4217",
		},
		{
			"unknown filter_tab",
			tinoleaf.NewListKPIs[User]().KPI(tinoleaf.NewNumberKPI[User]("a", "A").FilterTab("missing").Load(noop)),
			nil,
			"missing",
		},
		{
			"is_all filter_tab",
			tinoleaf.NewListKPIs[User]().KPI(tinoleaf.NewNumberKPI[User]("a", "A").FilterTab("all").Load(noop)),
			nil,
			"is_all",
		},
		{
			"too many charts",
			tinoleaf.NewListKPIs[User]().
				KPI(tinoleaf.NewNumberKPI[User]("a", "A").Load(noop)).
				Chart(noopChart("c1"), noopChart("c2"), noopChart("c3")),
			nil,
			"at most 2",
		},
		{
			"duplicate chart id with dashboard",
			tinoleaf.NewListKPIs[User]().
				KPI(tinoleaf.NewNumberKPI[User]("a", "A").Load(noop)).
				Chart(noopChart("shared-id")),
			[]tinoleaf.Widget[User]{noopChart("shared-id")},
			"two widgets use the id `shared-id`",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := checkPanelWith(tc.kpis, tc.widgets...)
			if err == nil {
				t.Fatalf("expected error containing %q, got nil", tc.wantErr)
			}
			if !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("error = %q, want substring %q", err.Error(), tc.wantErr)
			}
		})
	}
}
