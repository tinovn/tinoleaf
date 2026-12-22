//! Fixed business KPI strip and collapsed detail charts above a resource list table
//! (`ListKpis`, `Page.list_kpis`, `GET {path}/_list-kpis/{resource}`, `schema/v1` 1.20):
//! - Backward compatibility: resource without `list_kpis` omits `list_kpis` in `_schema` and answers `404` on `/_list-kpis/{resource}`.
//! - Strict authorization order (`401` -> `403` panel -> `404` -> `403` `!can_view_any`) on `/_list-kpis/{resource}`
//!   and on `/_widgets/{chart_id}` (automatically wrapping `R::can_view_any` even when `.can_view(..)` is omitted).
//! - Per-tile error isolation (`Err`, `NaN`, `Infinity`, omitted from batch) and whole-batch error -> always `200 ListKpisData`
//!   with `error: true` and no leaked SQL/error text.
//! - `Panel::check` validation (1..=6 items, valid/unique slug ids, valid ISO currency, decimals 0..=6, loader required,
//!   valid non-`is_all` `filter_tab`, <= 2 charts, unique widget ids across dashboard/custom pages/resources).
//! - SQL query count verification: `load_batch` adds exactly 1 SQL query; pagination/sort/search do not call `/_list-kpis`;
//!   collapsed detail charts emit 0 SQL queries until requested.
//! - Multi-database compatibility (SQLite, PostgreSQL 18, MySQL 8.4): empty table returns 0 (never NULL), soft-deleted
//!   rows are excluded, and two users with different `R::query(user)` branch scopes see distinct numbers matching their lists.

mod common;

use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

use common::{Category, NameInput, TestRenderer, User, assert_schema, configure_with, user};
use laravel::db::{self, Builder, Expr, FromRow, Row as DbRow};
use laravel::model::{Column, create, model, update};
use laravel::numeric::Decimal;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::json;
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

#[model(table = "adv_orders")]
pub struct KpiOrder {
    pub id: u64,
    pub code: String,
    pub branch: String,
    pub customer_id: Option<u64>,
    pub status: String,
    pub total: Option<i64>,
    pub items_count: Option<i32>,
    pub is_priority: bool,
    pub placed_at: Timestamp,
    pub note: Option<String>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = KpiOrder)]
#[validate(authenticated)]
pub struct KpiOrderInput {
    #[validate(required)]
    pub code: String,
}

struct KpiAggRow {
    pending: i64,
    shipping: i64,
    paid_revenue: i64,
    cancelled: i64,
}

impl FromRow for KpiAggRow {
    fn from_row(row: &DbRow) -> laravel::Result<Self> {
        Ok(Self {
            pending: decode_i64(row, 0)?,
            shipping: decode_i64(row, 1)?,
            paid_revenue: decode_i64(row, 2)?,
            cancelled: decode_i64(row, 3)?,
        })
    }
}

fn decode_i64(row: &DbRow, idx: usize) -> laravel::Result<i64> {
    if let Ok(opt) = row.try_get::<Option<i64>>(idx) {
        return Ok(opt.unwrap_or(0));
    }
    if let Ok(opt) = row.try_get::<Option<u64>>(idx) {
        return match opt {
            None => Ok(0),
            Some(v) => i64::try_from(v).map_err(|_| laravel::abort_with(500, "KPI aggregate overflows i64")),
        };
    }
    match row.try_get::<Option<Decimal>>(idx)? {
        None => Ok(0),
        Some(dec) => {
            let text = dec.to_string();
            let (int_part, frac_part) = match text.split_once('.') {
                Some((whole, frac)) => (whole, Some(frac)),
                None => (text.as_str(), None),
            };
            if frac_part.is_some_and(|frac| frac.bytes().any(|b| b != b'0')) {
                return Err(laravel::abort_with(
                    500,
                    format!("KPI aggregate expected integer decimal, got `{text}`"),
                ));
            }
            int_part
                .parse::<i64>()
                .map_err(|_| laravel::abort_with(500, format!("KPI aggregate `{text}` overflows i64")))
        }
    }
}

/// Resource with `load_batch` (1 SQL query) + 2 detail charts (one WITHOUT explicit `.can_view(..)`
/// to prove `Panel` wraps `R::can_view_any`, and one admin-only chart to prove per-chart hiding).
struct ScopedKpiOrders;

impl Resource for ScopedKpiOrders {
    type Model = KpiOrder;
    type User = User;
    type CreateInput = KpiOrderInput;
    type UpdateInput = KpiOrderInput;

    const SLUG: &'static str = "orders";
    const ICON: Icon = Icon::Clipboard;

    fn label() -> &'static str {
        "đơn hàng"
    }

    fn plural_label() -> &'static str {
        "Đơn hàng"
    }

    fn soft_delete_column() -> Option<Column<KpiOrder, Option<Timestamp>>> {
        Some(KpiOrder::deleted_at)
    }

    fn table(table: Table<KpiOrder>) -> Table<KpiOrder> {
        table
            .per_page(10)
            .tab(TableTab::all("Tất cả"))
            .tab(
                TableTab::<KpiOrder, User>::make("pending", "Chờ xử lý")
                    .query(|q, _user| q.filter(KpiOrder::status.eq("new"))),
            )
            .tab(
                TableTab::<KpiOrder, User>::make("shipping", "Đang giao")
                    .query(|q, _user| q.filter(KpiOrder::status.eq("ship"))),
            )
            .tab(
                TableTab::<KpiOrder, User>::make("cancelled", "Đã huỷ")
                    .query(|q, _user| q.filter(KpiOrder::status.eq("cancel"))),
            )
            .column(TextColumn::make(KpiOrder::code).label("Mã đơn").searchable().sortable())
            .column(TextColumn::make(KpiOrder::status).label("Trạng thái").sortable())
            .column(MoneyColumn::make(KpiOrder::total).label("Tổng tiền").vnd().sortable())
            .default_sort(KpiOrder::id, SortDirection::Asc)
    }

    fn form(form: Form<KpiOrder>) -> Form<KpiOrder> {
        form.field(TextInput::make(KpiOrder::code).label("Mã đơn").required())
    }

    fn query(user: &User) -> Builder<KpiOrder> {
        match user.role.as_str() {
            "admin" => KpiOrder::query(),
            "staff" => KpiOrder::query().filter(KpiOrder::branch.eq("HCM")),
            _ => KpiOrder::query().filter(KpiOrder::branch.eq("HN")),
        }
    }

    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff" | "viewer")
    }

    fn can_view(user: &User, _record: &KpiOrder) -> bool {
        Self::can_view_any(user)
    }

    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_update(user: &User, _record: &KpiOrder) -> bool {
        user.role == "admin"
    }

    fn can_delete(user: &User, _record: &KpiOrder) -> bool {
        user.role == "admin"
    }

    async fn create(input: KpiOrderInput) -> laravel::Result<KpiOrder> {
        create!(KpiOrder {
            code: input.code,
            branch: "HCM",
            status: "new",
            total: Some(100_000),
            items_count: Some(1),
            is_priority: false,
            placed_at: Timestamp::UNIX_EPOCH,
        })
        .await
    }

    async fn update(record: KpiOrder, _input: KpiOrderInput) -> laravel::Result<KpiOrder> {
        Ok(record)
    }

    async fn delete(record: KpiOrder) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn list_kpis() -> Option<ListKpis<User>> {
        Some(
            ListKpis::new()
                .kpi(
                    ListKpi::number("pending", "Chờ xử lý")
                        .icon(Icon::Clock)
                        .color(Color::Warning)
                        .filter_tab("pending"),
                )
                .kpi(
                    ListKpi::number("shipping", "Đang giao")
                        .icon(Icon::Send)
                        .color(Color::Info)
                        .filter_tab("shipping"),
                )
                .kpi(
                    ListKpi::money("paid-revenue", "Doanh thu đã thanh toán", "VND")
                        .icon(Icon::Coins)
                        .color(Color::Success),
                )
                .kpi(
                    ListKpi::number("cancelled", "Đã huỷ")
                        .icon(Icon::Warning)
                        .color(Color::Neutral)
                        .filter_tab("cancelled"),
                )
                .load_batch(|ctx| async move {
                    // Always query through `Self::query(&ctx.user)` and exclude soft-deleted rows.
                    let base = Self::query(&ctx.user)
                        .filter(KpiOrder::deleted_at.is_null())
                        .unordered();
                    let on = base.on.clone();
                    let source = db::sub(base, "_tl_kpi");
                    let row = Builder::<()>::new(on, source)
                        .select([
                            Expr::from(db::raw!("COUNT(CASE WHEN _tl_kpi.status = 'new' THEN 1 END)")).alias("pending"),
                            Expr::from(db::raw!("COUNT(CASE WHEN _tl_kpi.status = 'ship' THEN 1 END)"))
                                .alias("shipping"),
                            Expr::from(db::raw!(
                                "COALESCE(SUM(CASE WHEN _tl_kpi.status = 'paid' THEN _tl_kpi.total ELSE 0 END), 0)"
                            ))
                            .alias("paid_revenue"),
                            Expr::from(db::raw!("COUNT(CASE WHEN _tl_kpi.status = 'cancel' THEN 1 END)"))
                                .alias("cancelled"),
                        ])
                        .first::<KpiAggRow>()
                        .await?
                        .unwrap_or(KpiAggRow {
                            pending: 0,
                            shipping: 0,
                            paid_revenue: 0,
                            cancelled: 0,
                        });
                    Ok(vec![
                        ("pending", Ok(ListKpiValue::new(row.pending))),
                        ("shipping", Ok(ListKpiValue::new(row.shipping))),
                        ("paid-revenue", Ok(ListKpiValue::new(row.paid_revenue))),
                        ("cancelled", Ok(ListKpiValue::new(row.cancelled))),
                    ])
                })
                // Deliberately omits `.can_view(...)` to verify automatic `R::can_view_any` wrapping!
                .chart(
                    ChartWidget::<User>::make("orders-list-trend", "Xu hướng đơn hàng")
                        .line()
                        .number()
                        .ranges([("7d", "7 ngày"), ("14d", "14 ngày")])
                        .default_range("14d")
                        .load(|ctx| async move {
                            let count = Self::query(&ctx.user)
                                .filter(KpiOrder::deleted_at.is_null())
                                .count()
                                .await? as i64;
                            Ok(ChartData::new(["Hôm nay"]).series(ChartSeries::new("Số đơn", [count])))
                        }),
                )
                .chart(
                    ChartWidget::<User>::make("orders-admin-chart", "Chi tiết quản trị")
                        .bar()
                        .number()
                        .can_view(|u: &User| u.role == "admin")
                        .load(|_ctx| async move { Ok(ChartData::new(["T1"]).series(ChartSeries::new("A", [1]))) }),
                )
                .charts_label("Xem biểu đồ đơn hàng"),
        )
    }
}

/// Resource WITHOUT `list_kpis` (backward compat check) + restricted user check.
struct PlainCategories;

impl Resource for PlainCategories {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;

    const SLUG: &'static str = "categories";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "danh mục"
    }
    fn plural_label() -> &'static str {
        "Danh mục"
    }
    fn table(table: Table<Category>) -> Table<Category> {
        table.column(TextColumn::make(Category::name).label("Tên"))
    }
    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name).label("Tên").required())
    }
    fn query(_user: &User) -> Builder<Category> {
        Category::query()
    }
    fn can_view_any(user: &User) -> bool {
        user.role != "customer"
    }
    fn can_view(user: &User, _record: &Category) -> bool {
        Self::can_view_any(user)
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _record: &Category) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &Category) -> bool {
        user.role == "admin"
    }
    async fn create(input: NameInput) -> laravel::Result<Category> {
        create!(Category { name: input.name }).await
    }
    async fn update(record: Category, _input: NameInput) -> laravel::Result<Category> {
        Ok(record)
    }
    async fn delete(record: Category) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Separate model for error-isolation tests so `Panel::check` allows two resources in one panel.
#[model(table = "products")]
pub struct FaultyModel {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = FaultyModel)]
#[validate(authenticated)]
pub struct FaultyInput {
    #[validate(required)]
    pub name: String,
}

struct IsolatedFaultResource;

impl Resource for IsolatedFaultResource {
    type Model = FaultyModel;
    type User = User;
    type CreateInput = FaultyInput;
    type UpdateInput = FaultyInput;

    const SLUG: &'static str = "faulty";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mục"
    }
    fn plural_label() -> &'static str {
        "Mục lỗi"
    }
    fn table(table: Table<FaultyModel>) -> Table<FaultyModel> {
        table.column(TextColumn::make(FaultyModel::name).label("Tên"))
    }
    fn form(form: Form<FaultyModel>) -> Form<FaultyModel> {
        form.field(TextInput::make(FaultyModel::name).label("Tên").required())
    }
    fn query(_user: &User) -> Builder<FaultyModel> {
        FaultyModel::query()
    }
    fn can_view_any(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_view(user: &User, _record: &FaultyModel) -> bool {
        user.role == "admin"
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _record: &FaultyModel) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &FaultyModel) -> bool {
        user.role == "admin"
    }
    async fn create(input: FaultyInput) -> laravel::Result<FaultyModel> {
        create!(FaultyModel { name: input.name }).await
    }
    async fn update(record: FaultyModel, _input: FaultyInput) -> laravel::Result<FaultyModel> {
        Ok(record)
    }
    async fn delete(record: FaultyModel) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn list_kpis() -> Option<ListKpis<User>> {
        Some(
            ListKpis::new()
                .kpi(
                    ListKpi::number("ok-tile", "Bình thường")
                        .load(|_ctx| async { Ok(ListKpiValue::new(7).note("Hôm nay: +2")) }),
                )
                .kpi(ListKpi::number("err-tile", "Lỗi SQL").load(|_ctx| async {
                    Err(laravel::abort_with(500, "SELECT secret_col FROM private_table failed"))
                }))
                .kpi(
                    ListKpi::percent("nan-tile", "Chia không")
                        .decimals(1)
                        .load(|_ctx| async { Ok(ListKpiValue::new(f64::NAN)) }),
                )
                .kpi(ListKpi::number("inf-tile", "Vô cực").load(|_ctx| async { Ok(ListKpiValue::new(f64::INFINITY)) }))
                .kpi(
                    ListKpi::number("empty-note-tile", "Ghi chú rỗng")
                        .load(|_ctx| async { Ok(ListKpiValue::new(42).note("")) }),
                ),
        )
    }
}

/// Separate resource whose `load_batch` itself fails to verify Coordinator §6.2 (200 with all `error: true`).
#[model(table = "tags")]
pub struct BatchFailModel {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = BatchFailModel)]
#[validate(authenticated)]
pub struct BatchFailInput {
    #[validate(required)]
    pub name: String,
}

struct BatchFailResource;

impl Resource for BatchFailResource {
    type Model = BatchFailModel;
    type User = User;
    type CreateInput = BatchFailInput;
    type UpdateInput = BatchFailInput;

    const SLUG: &'static str = "batch-fail";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "nhãn"
    }
    fn plural_label() -> &'static str {
        "Nhãn"
    }
    fn table(table: Table<BatchFailModel>) -> Table<BatchFailModel> {
        table.column(TextColumn::make(BatchFailModel::name).label("Tên"))
    }
    fn form(form: Form<BatchFailModel>) -> Form<BatchFailModel> {
        form.field(TextInput::make(BatchFailModel::name).label("Tên").required())
    }
    fn query(_user: &User) -> Builder<BatchFailModel> {
        BatchFailModel::query()
    }
    fn can_view_any(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_view(user: &User, _record: &BatchFailModel) -> bool {
        user.role == "admin"
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _record: &BatchFailModel) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &BatchFailModel) -> bool {
        user.role == "admin"
    }
    async fn create(input: BatchFailInput) -> laravel::Result<BatchFailModel> {
        create!(BatchFailModel { name: input.name }).await
    }
    async fn update(record: BatchFailModel, _input: BatchFailInput) -> laravel::Result<BatchFailModel> {
        Ok(record)
    }
    async fn delete(record: BatchFailModel) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn list_kpis() -> Option<ListKpis<User>> {
        Some(
            ListKpis::new()
                .kpi(ListKpi::number("first", "Ô một"))
                .kpi(ListKpi::number("second", "Ô hai"))
                .load_batch(|_ctx| async { Err(laravel::abort_with(500, "connection lost to secret_db_host:5432")) }),
        )
    }
}

fn test_panel() -> Panel<User> {
    Panel::make("admin")
        .brand("Shop")
        .access(|u: &User| u.role != "customer")
        .resource::<ScopedKpiOrders>()
        .resource::<PlainCategories>()
        .resource::<IsolatedFaultResource>()
        .resource::<BatchFailResource>()
}

static REPORTED_ERRORS: AtomicUsize = AtomicUsize::new(0);

fn create_app() -> Application {
    configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(test_panel))
        .with_errors(|errors, _| {
            errors.report_all(|_| {
                REPORTED_ERRORS.fetch_add(1, Ordering::SeqCst);
            });
        })
        .create()
}

async fn seed_order(code: &str, branch: &str, status: &str, total: i64, trashed: bool) -> KpiOrder {
    let mut rec = create!(KpiOrder {
        code: code.to_owned(),
        branch: branch.to_owned(),
        status: status.to_owned(),
        total: Some(total),
        items_count: Some(1),
        is_priority: false,
        placed_at: Timestamp::UNIX_EPOCH,
    })
    .await
    .expect("create order");
    if trashed {
        update!(rec {
            deleted_at: Some(Timestamp::now())
        })
        .await
        .expect("soft delete order");
    }
    rec
}

#[laravel::test(app = create_app)]
async fn backward_compatibility_and_authorization_order(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let customer = user("customer").await;
    let restricted = user("no_orders").await;

    // Resource without list_kpis omits `list_kpis` in `_schema` and answers 404 on `/_list-kpis`.
    let cat_schema = app
        .get("/admin/_schema?page=categories")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    cat_schema.assert_ok();
    assert_schema("Page", &cat_schema.json());
    assert!(cat_schema.json().get("list_kpis").is_none());

    app.get("/admin/_list-kpis/categories")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_status(404);

    // Authorization order on `/_list-kpis/{resource}`: 401 -> 403 panel -> 404 -> 403 !can_view_any.
    app.get("/admin/_list-kpis/orders")
        .header("accept", "application/json")
        .await
        .assert_status(401);
    app.get("/admin/_list-kpis/orders")
        .header("accept", "application/json")
        .acting_as(&customer)
        .await
        .assert_status(403);
    app.get("/admin/_list-kpis/unknown")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_status(404);
    app.get("/admin/_list-kpis/orders")
        .header("accept", "application/json")
        .acting_as(&restricted)
        .await
        .assert_status(403);

    // Authorization order on detail ChartWidget (`orders-list-trend` omitted `.can_view(..)`):
    // 401 -> 403 panel -> 404 -> 403 !R::can_view_any (BEFORE ?range= 422!).
    app.get("/admin/_widgets/orders-list-trend")
        .header("accept", "application/json")
        .await
        .assert_status(401);
    app.get("/admin/_widgets/orders-list-trend")
        .header("accept", "application/json")
        .acting_as(&customer)
        .await
        .assert_status(403);
    app.get("/admin/_widgets/orders-list-trend?range=bogus")
        .header("accept", "application/json")
        .acting_as(&restricted)
        .await
        .assert_status(403);
    app.get("/admin/_widgets/orders-list-trend?range=bogus")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_status(422);
    // Admin-only detail chart: hidden from staff in `_schema` and 403 on `_widgets`.
    app.get("/admin/_widgets/orders-admin-chart")
        .header("accept", "application/json")
        .acting_as(&staff)
        .await
        .assert_status(403);

    // `_schema?page=orders`: admin sees both charts; staff sees only `orders-list-trend`.
    let admin_schema = app
        .get("/admin/_schema?page=orders")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    admin_schema.assert_ok();
    assert_schema("Page", &admin_schema.json());
    assert_eq!(admin_schema.json()["list_kpis"]["charts"].as_array().unwrap().len(), 2);

    let staff_schema = app
        .get("/admin/_schema?page=orders")
        .header("accept", "application/json")
        .acting_as(&staff)
        .await;
    staff_schema.assert_ok();
    let staff_body = staff_schema.json();
    assert_schema("Page", &staff_body);
    let staff_charts = staff_body["list_kpis"]["charts"].as_array().unwrap();
    assert_eq!(staff_charts.len(), 1);
    assert_eq!(staff_charts[0]["id"], "orders-list-trend");
}

#[laravel::test(app = create_app)]
async fn per_tile_and_whole_batch_error_isolation(app: Application) {
    let admin = user("admin").await;

    // Per-tile errors: ok, Err, NaN, Infinity, empty note -> 200 with isolated `error: true` and no leaked SQL.
    REPORTED_ERRORS.store(0, Ordering::SeqCst);
    let res = app
        .get("/admin/_list-kpis/faulty")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    res.assert_ok();
    assert_eq!(
        REPORTED_ERRORS.load(Ordering::SeqCst),
        3,
        "err-tile, nan-tile, and inf-tile must each be reported once"
    );
    let body = res.json();
    assert_schema("ListKpisData", &body);
    let raw = serde_json::to_string(&body).unwrap();
    assert!(!raw.contains("secret_col"));
    assert!(!raw.contains("private_table"));
    assert_eq!(
        body,
        json!({
            "items": [
                { "id": "ok-tile", "value": 7, "note": "Hôm nay: +2" },
                { "id": "err-tile", "error": true },
                { "id": "nan-tile", "error": true },
                { "id": "inf-tile", "error": true },
                { "id": "empty-note-tile", "value": 42 },
            ]
        })
    );

    // Whole-batch failure -> always 200 with every tile `error: true`, reported once, and no leaked DB host.
    REPORTED_ERRORS.store(0, Ordering::SeqCst);
    let batch_res = app
        .get("/admin/_list-kpis/batch-fail")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    batch_res.assert_ok();
    assert_eq!(
        REPORTED_ERRORS.load(Ordering::SeqCst),
        1,
        "load_batch failure must be reported exactly once"
    );
    let batch_body = batch_res.json();
    assert_schema("ListKpisData", &batch_body);
    let batch_raw = serde_json::to_string(&batch_body).unwrap();
    assert!(!batch_raw.contains("secret_db_host"));
    assert_eq!(
        batch_body,
        json!({
            "items": [
                { "id": "first", "error": true },
                { "id": "second", "error": true },
            ]
        })
    );
}

#[laravel::test(app = create_app)]
async fn empty_table_scoping_trash_and_sql_count(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await; // HCM scope
    let viewer = user("viewer").await; // HN scope

    // 1) Empty table: returns 0 for counts and money (never NULL / error) on SQLite, PG 18, and MySQL 8.4.
    let empty_res = app
        .get("/admin/_list-kpis/orders")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    empty_res.assert_ok();
    let empty_body = empty_res.json();
    assert_schema("ListKpisData", &empty_body);
    assert_eq!(
        empty_body,
        json!({
            "items": [
                { "id": "pending", "value": 0 },
                { "id": "shipping", "value": 0 },
                { "id": "paid-revenue", "value": 0 },
                { "id": "cancelled", "value": 0 },
            ]
        })
    );

    // 2) Seed two branches + soft-deleted rows.
    seed_order("HCM-1", "HCM", "new", 100_000, false).await;
    seed_order("HCM-2", "HCM", "new", 200_000, false).await;
    seed_order("HCM-3", "HCM", "ship", 300_000, false).await;
    seed_order("HCM-4", "HCM", "paid", 500_000, false).await;
    seed_order("HCM-5", "HCM", "paid", 750_000, false).await;
    seed_order("HCM-6", "HCM", "cancel", 90_000, false).await;
    // Soft-deleted rows MUST be excluded from KPI counts and revenue.
    seed_order("HCM-DEL-1", "HCM", "new", 999_000, true).await;
    seed_order("HCM-DEL-2", "HCM", "paid", 8_888_000, true).await;

    seed_order("HN-1", "HN", "new", 150_000, false).await;
    seed_order("HN-2", "HN", "paid", 400_000, false).await;
    seed_order("HN-DEL-1", "HN", "paid", 7_777_000, true).await;

    // 3) Measure SQL query count for `/_list-kpis/orders` (must add exactly 1 aggregate query on `adv_orders`).
    let order_sql_count = Arc::new(AtomicUsize::new(0));
    let counter = order_sql_count.clone();
    db::listen(move |info| {
        let lower = info.sql.to_ascii_lowercase();
        if lower.contains("adv_orders") {
            counter.fetch_add(1, Ordering::SeqCst);
        }
    });

    // Opening list schema + rows without expanding detail charts does NOT query `orders-list-trend`.
    order_sql_count.store(0, Ordering::SeqCst);
    let schema_res = app
        .get("/admin/_schema?page=orders")
        .header("accept", "application/json")
        .acting_as(&staff)
        .await;
    schema_res.assert_ok();
    assert_eq!(
        order_sql_count.load(Ordering::SeqCst),
        0,
        "_schema must run 0 SQL queries for list_kpis or collapsed detail charts"
    );

    order_sql_count.store(0, Ordering::SeqCst);
    let staff_kpi_res = app
        .get("/admin/_list-kpis/orders")
        .header("accept", "application/json")
        .acting_as(&staff)
        .await;
    staff_kpi_res.assert_ok();
    assert_eq!(
        order_sql_count.load(Ordering::SeqCst),
        1,
        "GET /_list-kpis/orders with load_batch must execute exactly 1 SQL query on adv_orders"
    );
    let staff_kpi = staff_kpi_res.json();
    assert_schema("ListKpisData", &staff_kpi);
    assert_eq!(
        staff_kpi,
        json!({
            "items": [
                { "id": "pending", "value": 2 },
                { "id": "shipping", "value": 1 },
                { "id": "paid-revenue", "value": 1_250_000 },
                { "id": "cancelled", "value": 1 },
            ]
        })
    );

    // 4) Viewer (HN scope) gets a different set of numbers matching their own list/tabs.
    let viewer_kpi = app
        .get("/admin/_list-kpis/orders")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .json();
    assert_eq!(
        viewer_kpi,
        json!({
            "items": [
                { "id": "pending", "value": 1 },
                { "id": "shipping", "value": 0 },
                { "id": "paid-revenue", "value": 400_000 },
                { "id": "cancelled", "value": 0 },
            ]
        })
    );

    // 5) Verify tile counts match the exact row counts returned by `_rows/orders?tab=<slug>` for each user.
    for (u, expected_pending) in [(&staff, 2u64), (&viewer, 1u64), (&admin, 3u64)] {
        let rows = app
            .get("/admin/_rows/orders?tab=pending")
            .header("accept", "application/json")
            .acting_as(u)
            .await
            .json();
        assert_eq!(rows["total"].as_u64(), Some(expected_pending));
    }

    // 6) Expanding the detail chart calls `_widgets/orders-list-trend` and returns scoped count.
    order_sql_count.store(0, Ordering::SeqCst);
    let chart_res = app
        .get("/admin/_widgets/orders-list-trend")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await;
    chart_res.assert_ok();
    assert_schema("ChartWidgetData", &chart_res.json());
    assert_eq!(chart_res.json()["series"][0]["values"], json!([2]));
    assert_eq!(order_sql_count.load(Ordering::SeqCst), 1);
}

#[test]
fn panel_check_rejects_invalid_list_kpis_configurations() {
    macro_rules! check_resource {
        ($name:ident, $kpis:expr) => {{
            struct $name;
            impl Resource for $name {
                type Model = KpiOrder;
                type User = User;
                type CreateInput = KpiOrderInput;
                type UpdateInput = KpiOrderInput;
                const SLUG: &'static str = "orders";
                const ICON: Icon = Icon::Clipboard;
                fn label() -> &'static str {
                    "đơn hàng"
                }
                fn plural_label() -> &'static str {
                    "Đơn hàng"
                }
                fn table(table: Table<KpiOrder>) -> Table<KpiOrder> {
                    table
                        .tab(TableTab::all("Tất cả"))
                        .tab(
                            TableTab::<KpiOrder, User>::make("pending", "Chờ xử lý")
                                .query(|q, _| q.filter(KpiOrder::status.eq("new"))),
                        )
                        .column(TextColumn::make(KpiOrder::code))
                }
                fn form(form: Form<KpiOrder>) -> Form<KpiOrder> {
                    form.field(TextInput::make(KpiOrder::code))
                }
                fn query(_user: &User) -> Builder<KpiOrder> {
                    KpiOrder::query()
                }
                fn can_view_any(_user: &User) -> bool {
                    true
                }
                fn can_view(_user: &User, _record: &KpiOrder) -> bool {
                    true
                }
                fn can_create(_user: &User) -> bool {
                    true
                }
                fn can_update(_user: &User, _record: &KpiOrder) -> bool {
                    true
                }
                fn can_delete(_user: &User, _record: &KpiOrder) -> bool {
                    true
                }
                async fn create(input: KpiOrderInput) -> laravel::Result<KpiOrder> {
                    create!(KpiOrder {
                        code: input.code,
                        branch: "HCM",
                        status: "new",
                        total: Some(0),
                        items_count: Some(1),
                        is_priority: false,
                        placed_at: Timestamp::UNIX_EPOCH,
                    })
                    .await
                }
                async fn update(record: KpiOrder, _input: KpiOrderInput) -> laravel::Result<KpiOrder> {
                    Ok(record)
                }
                async fn delete(record: KpiOrder) -> laravel::Result<()> {
                    record.delete().await?;
                    Ok(())
                }
                fn list_kpis() -> Option<ListKpis<User>> {
                    Some($kpis)
                }
            }
            Panel::<User>::make("admin")
                .access(|_| true)
                .resource::<$name>()
                .check()
        }};
    }

    // Empty KPIs
    let err = check_resource!(EmptyKpis, ListKpis::new()).unwrap_err().to_string();
    assert!(err.contains("1 to 6"), "{err}");

    // > 6 KPIs
    let err = check_resource!(
        TooManyKpis,
        ListKpis::new()
            .kpi(ListKpi::number("a", "A").load(|_| async { Ok(0.into()) }))
            .kpi(ListKpi::number("b", "B").load(|_| async { Ok(0.into()) }))
            .kpi(ListKpi::number("c", "C").load(|_| async { Ok(0.into()) }))
            .kpi(ListKpi::number("d", "D").load(|_| async { Ok(0.into()) }))
            .kpi(ListKpi::number("e", "E").load(|_| async { Ok(0.into()) }))
            .kpi(ListKpi::number("f", "F").load(|_| async { Ok(0.into()) }))
            .kpi(ListKpi::number("g", "G").load(|_| async { Ok(0.into()) }))
    )
    .unwrap_err()
    .to_string();
    assert!(err.contains("1 to 6"), "{err}");

    // Duplicate tile id
    let err = check_resource!(
        DupId,
        ListKpis::new()
            .kpi(ListKpi::number("dup", "A").load(|_| async { Ok(0.into()) }))
            .kpi(ListKpi::number("dup", "B").load(|_| async { Ok(0.into()) }))
    )
    .unwrap_err()
    .to_string();
    assert!(err.contains("duplicate"), "{err}");

    // Missing loader
    let err = check_resource!(MissingLoader, ListKpis::new().kpi(ListKpi::number("a", "A")))
        .unwrap_err()
        .to_string();
    assert!(err.contains("load"), "{err}");

    // Invalid currency
    let err = check_resource!(
        BadCurrency,
        ListKpis::new().kpi(ListKpi::money("rev", "Rev", "vnd").load(|_| async { Ok(0.into()) }))
    )
    .unwrap_err()
    .to_string();
    assert!(err.contains("ISO 4217"), "{err}");

    // Unknown filter_tab
    let err = check_resource!(
        BadTab,
        ListKpis::new().kpi(
            ListKpi::number("a", "A")
                .filter_tab("missing")
                .load(|_| async { Ok(0.into()) })
        )
    )
    .unwrap_err()
    .to_string();
    assert!(err.contains("missing"), "{err}");

    // `is_all` tab as filter_tab
    let err = check_resource!(
        AllTab,
        ListKpis::new().kpi(
            ListKpi::number("a", "A")
                .filter_tab("all")
                .load(|_| async { Ok(0.into()) })
        )
    )
    .unwrap_err()
    .to_string();
    assert!(err.contains("is_all"), "{err}");

    // > 2 charts
    let err = check_resource!(
        TooManyCharts,
        ListKpis::new()
            .kpi(ListKpi::number("a", "A").load(|_| async { Ok(0.into()) }))
            .chart(ChartWidget::make("c1", "C1").load(|_| async { Ok(ChartData::new(["A"])) }))
            .chart(ChartWidget::make("c2", "C2").load(|_| async { Ok(ChartData::new(["A"])) }))
            .chart(ChartWidget::make("c3", "C3").load(|_| async { Ok(ChartData::new(["A"])) }))
    )
    .unwrap_err()
    .to_string();
    assert!(err.contains("at most 2"), "{err}");

    // Duplicate chart id colliding with dashboard widget
    struct CollideChart;
    impl Resource for CollideChart {
        type Model = KpiOrder;
        type User = User;
        type CreateInput = KpiOrderInput;
        type UpdateInput = KpiOrderInput;
        const SLUG: &'static str = "orders";
        const ICON: Icon = Icon::Clipboard;
        fn label() -> &'static str {
            "đơn"
        }
        fn plural_label() -> &'static str {
            "Đơn"
        }
        fn table(table: Table<KpiOrder>) -> Table<KpiOrder> {
            table.column(TextColumn::make(KpiOrder::code))
        }
        fn form(form: Form<KpiOrder>) -> Form<KpiOrder> {
            form.field(TextInput::make(KpiOrder::code))
        }
        fn query(_user: &User) -> Builder<KpiOrder> {
            KpiOrder::query()
        }
        fn can_view_any(_user: &User) -> bool {
            true
        }
        fn can_view(_user: &User, _record: &KpiOrder) -> bool {
            true
        }
        fn can_create(_user: &User) -> bool {
            true
        }
        fn can_update(_user: &User, _record: &KpiOrder) -> bool {
            true
        }
        fn can_delete(_user: &User, _record: &KpiOrder) -> bool {
            true
        }
        async fn create(input: KpiOrderInput) -> laravel::Result<KpiOrder> {
            create!(KpiOrder {
                code: input.code,
                branch: "HCM",
                status: "new",
                total: Some(0),
                items_count: Some(1),
                is_priority: false,
                placed_at: Timestamp::UNIX_EPOCH,
            })
            .await
        }
        async fn update(record: KpiOrder, _input: KpiOrderInput) -> laravel::Result<KpiOrder> {
            Ok(record)
        }
        async fn delete(record: KpiOrder) -> laravel::Result<()> {
            record.delete().await?;
            Ok(())
        }
        fn list_kpis() -> Option<ListKpis<User>> {
            Some(
                ListKpis::new()
                    .kpi(ListKpi::number("a", "A").load(|_| async { Ok(0.into()) }))
                    .chart(ChartWidget::make("shared-id", "Trùng").load(|_| async { Ok(ChartData::new(["A"])) })),
            )
        }
    }
    let err = Panel::<User>::make("admin")
        .access(|_| true)
        .resource::<CollideChart>()
        .widget(ChartWidget::make("shared-id", "Dashboard").load(|_| async { Ok(ChartData::new(["A"])) }))
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("two widgets use the id `shared-id`"), "{err}");
}
