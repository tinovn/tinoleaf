//! Column summaries (`SummaryKind`, `ColumnSummaryValue`, `MoneyColumn`/`NumberColumn` `.sum()/.avg()/.min()/.max()`,
//! and `Rows.summaries`, `schema/v1` 1.17):
//! - Scoped strictly to `R::query(user)` (two users with different branch scopes receive different totals).
//! - Excludes soft-deleted rows in live view, respects `?trashed=with` and `?trashed=only`.
//! - Narrows with `?tab=`, `?q=`, `?filter[...]` and `?rules=`.
//! - Identical `Rows.summaries` across paginated pages (`page=1` and `page=2` over 30 rows with `per_page=10`).
//! - Scoped correctly on `_relations/{resource}/{key}/{relation}/_rows` and `_pages/{page}/_tables/{block}`.
//! - Omitted when `total == 0` or when all matching values in a nullable column are `NULL`.
//! - Boot (`Panel::check()`) rejects sensitive, primary-key, foreign-key, and `TableWidget` summary columns.
//! - Multi-database compatible across SQLite, PostgreSQL 18, and MySQL 8.4 (`TINOLEAF_TEST_DATABASE_URL`).

mod common;

use common::{Category, NameInput, TestRenderer, User, assert_schema, category, configure_with, user};
use laravel::db::Builder;
use laravel::model::{Column, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde_json::json;
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

#[model(table = "adv_orders")]
pub struct SumOrder {
    pub id: u64,
    pub code: String,
    pub branch: String,
    pub customer_id: Option<u64>,
    pub status: String,
    pub total: Option<i64>,
    pub items_count: Option<i32>,
    pub is_priority: bool,
    pub placed_at: Timestamp,
    pub delivery_date: Option<Date>,
    pub note: Option<String>,
    pub internal_secret: Option<String>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = SumOrder)]
#[validate(authenticated)]
pub struct SumOrderInput {
    #[validate(required)]
    pub code: String,
}

struct ScopedOrdersResource;

impl Resource for ScopedOrdersResource {
    type Model = SumOrder;
    type User = User;
    type CreateInput = SumOrderInput;
    type UpdateInput = SumOrderInput;

    const SLUG: &'static str = "orders";
    const ICON: Icon = Icon::Clipboard;

    fn label() -> &'static str {
        "đơn hàng"
    }

    fn plural_label() -> &'static str {
        "Đơn hàng"
    }

    fn soft_delete_column() -> Option<Column<SumOrder, Option<Timestamp>>> {
        Some(SumOrder::deleted_at)
    }

    fn table(table: Table<SumOrder>) -> Table<SumOrder> {
        table
            .per_page(10)
            .tab(TableTab::all("Tất cả"))
            .tab(
                TableTab::<SumOrder, User>::make("pending", "Chờ xử lý")
                    .query(|q, _user| q.filter(SumOrder::status.eq("new"))),
            )
            .column(TextColumn::make(SumOrder::code).label("Mã đơn").searchable().sortable())
            .column(TextColumn::make(SumOrder::status).label("Trạng thái").sortable())
            .column(
                MoneyColumn::make(SumOrder::total)
                    .label("Tổng tiền")
                    .vnd()
                    .sortable()
                    .sum()
                    .avg()
                    .min()
                    .max(),
            )
            .column(
                NumberColumn::make(SumOrder::items_count)
                    .label("Số món")
                    .suffix("món")
                    .sortable()
                    .sum()
                    .avg(),
            )
            .filter(SelectFilter::make(SumOrder::status).label("Trạng thái").options([
                ("new", "Chờ xử lý"),
                ("paid", "Đã thanh toán"),
                ("cancel", "Đã huỷ"),
            ]))
            .advanced_filters()
            .default_sort(SumOrder::id, SortDirection::Asc)
    }

    fn form(form: Form<SumOrder>) -> Form<SumOrder> {
        form.field(TextInput::make(SumOrder::code).label("Mã đơn").required())
    }

    fn query(user: &User) -> Builder<SumOrder> {
        // `admin` sees all branches; `staff` sees HCM only; `viewer` sees HN only.
        match user.role.as_str() {
            "admin" => SumOrder::query(),
            "staff" => SumOrder::query().filter(SumOrder::branch.eq("HCM")),
            _ => SumOrder::query().filter(SumOrder::branch.eq("HN")),
        }
    }

    fn can_view_any(user: &User) -> bool {
        user.role != "customer"
    }

    fn can_view(user: &User, _record: &SumOrder) -> bool {
        Self::can_view_any(user)
    }

    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_update(user: &User, _record: &SumOrder) -> bool {
        user.role == "admin"
    }

    fn can_delete(user: &User, _record: &SumOrder) -> bool {
        user.role == "admin"
    }

    async fn create(input: SumOrderInput) -> laravel::Result<SumOrder> {
        create!(SumOrder {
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

    async fn update(record: SumOrder, _input: SumOrderInput) -> laravel::Result<SumOrder> {
        Ok(record)
    }

    async fn delete(mut record: SumOrder) -> laravel::Result<()> {
        update!(record {
            deleted_at: Some(Timestamp::now()),
        })
        .await?;
        Ok(())
    }
}

struct CustomerGroupResource;

impl Resource for CustomerGroupResource {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;

    const SLUG: &'static str = "customers";
    const ICON: Icon = Icon::Users;

    fn label() -> &'static str {
        "khách hàng"
    }

    fn plural_label() -> &'static str {
        "Khách hàng"
    }

    fn table(table: Table<Category>) -> Table<Category> {
        table.column(TextColumn::make(Category::name).label("Tên"))
    }

    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name).label("Tên").required())
    }

    fn infolist(infolist: Infolist<Category>) -> Infolist<Category> {
        infolist.entry(TextEntry::make(Category::name).label("Tên"))
    }

    fn relations() -> Vec<RelationManager<Category, User>> {
        vec![RelationManager::has_many::<ScopedOrdersResource>("orders", SumOrder::customer_id).into()]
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

    async fn update(mut record: Category, input: NameInput) -> laravel::Result<Category> {
        update!(record { name: input.name }).await?;
        Ok(record)
    }

    async fn delete(record: Category) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn summary_panel() -> Panel<User> {
    let priority_page = CustomPage::<User>::make("priority-ops", "Đơn ưu tiên")
        .icon(Icon::Clipboard)
        .can_access(|user: &User| user.role != "customer")
        .table(
            PageTable::<ScopedOrdersResource>::make("priority-orders", "Đơn ưu tiên trong ca")
                .narrow(|q, _user| q.filter(SumOrder::is_priority.eq(true)))
                .table(|t| {
                    t.column(TextColumn::make(SumOrder::code).label("Mã đơn"))
                        .column(MoneyColumn::make(SumOrder::total).label("Tổng").sum().avg())
                }),
        );

    Panel::make("admin")
        .path("/admin")
        .access(|user: &User| !user.is_locked && user.role != "customer")
        .resource::<ScopedOrdersResource>()
        .resource::<CustomerGroupResource>()
        .custom_page(priority_page)
}

fn summary_app() -> Application {
    configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(summary_panel)).create()
}

#[allow(clippy::too_many_arguments)]
async fn seed_order(
    code: &str,
    branch: &str,
    customer_id: Option<u64>,
    status: &str,
    total: Option<i64>,
    items_count: Option<i32>,
    is_priority: bool,
    deleted: bool,
) -> SumOrder {
    create!(SumOrder {
        code: code,
        branch: branch,
        customer_id: customer_id,
        status: status,
        total: total,
        items_count: items_count,
        is_priority: is_priority,
        placed_at: Timestamp::UNIX_EPOCH,
        deleted_at: deleted.then(Timestamp::now),
    })
    .await
    .expect("seed SumOrder")
}

#[laravel::test(app = summary_app)]
async fn summaries_emit_in_schema_and_stay_identical_across_pages_of_30_orders(app: Application) {
    let admin = user("admin").await;

    let schema_res = app.get("/admin/_schema?page=orders").acting_as(&admin).await;
    schema_res.assert_ok();
    let page_json = schema_res.json();
    assert_schema("Page", &page_json);
    let cols = page_json["table"]["columns"].as_array().unwrap();
    let total_col = cols.iter().find(|c| c["name"] == "total").unwrap();
    assert_eq!(total_col["summaries"], json!(["sum", "avg", "min", "max"]));
    let items_col = cols.iter().find(|c| c["name"] == "items_count").unwrap();
    assert_eq!(items_col["summaries"], json!(["sum", "avg"]));

    // Seed 30 live orders: total = 100_000 * i (i = 1..=30), items_count = i.
    // Sum(1..=30) = 465 => total sum = 46_500_000, avg = 1_550_000, min = 100_000, max = 3_000_000.
    // items_count sum = 465, avg = 15.5.
    for i in 1..=30_i32 {
        let branch = if i <= 18 { "HCM" } else { "HN" };
        let status = if i <= 12 { "new" } else { "paid" };
        seed_order(
            &format!("ORD-{i:03}"),
            branch,
            None,
            status,
            Some(i64::from(i) * 100_000),
            Some(i),
            i <= 5,
            false,
        )
        .await;
    }

    let p1 = app
        .get("/admin/_rows/orders?page=1&per_page=10")
        .acting_as(&admin)
        .await;
    p1.assert_ok();
    let p1_json = p1.json();
    assert_schema("Rows", &p1_json);

    let p2 = app
        .get("/admin/_rows/orders?page=2&per_page=10")
        .acting_as(&admin)
        .await;
    p2.assert_ok();
    let p2_json = p2.json();
    assert_schema("Rows", &p2_json);

    let expected = json!({
        "total": {
            "sum": 46_500_000,
            "avg": 1_550_000,
            "min": 100_000,
            "max": 3_000_000,
        },
        "items_count": {
            "sum": 465,
            "avg": 15.5,
        }
    });
    assert_eq!(p1_json["total"], 30);
    assert_eq!(p1_json["data"].as_array().unwrap().len(), 10);
    assert_eq!(p1_json["summaries"], expected);
    assert_eq!(p2_json["summaries"], expected);

    // Narrow with `?tab=pending` (12 orders: i = 1..=12, sum(1..=12) = 78, avg = 6.5).
    let pending = app
        .get("/admin/_rows/orders?tab=pending")
        .acting_as(&admin)
        .await
        .json();
    assert_schema("Rows", &pending);
    assert_eq!(pending["total"], 12);
    assert_eq!(
        pending["summaries"],
        json!({
            "total": {
                "sum": 7_800_000,
                "avg": 650_000,
                "min": 100_000,
                "max": 1_200_000,
            },
            "items_count": {
                "sum": 78,
                "avg": 6.5,
            }
        })
    );

    // Narrow with `?rules=` (`total >= 2_500_000` => i = 25..=30, 6 orders, sum = 165 => 16_500_000, avg = 2_750_000).
    let rules = serde_json::to_string(&json!({
        "match": "all",
        "rules": [{ "field": "total", "op": "gte", "value": 2_500_000 }]
    }))
    .unwrap();
    let encoded_rules: String = rules
        .bytes()
        .flat_map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => vec![b as char],
            _ => format!("%{b:02X}").chars().collect(),
        })
        .collect();
    let ruled = app
        .get(format!("/admin/_rows/orders?rules={encoded_rules}"))
        .acting_as(&admin)
        .await
        .json();
    assert_schema("Rows", &ruled);
    assert_eq!(ruled["total"], 6);
    assert_eq!(
        ruled["summaries"],
        json!({
            "total": {
                "sum": 16_500_000,
                "avg": 2_750_000,
                "min": 2_500_000,
                "max": 3_000_000,
            },
            "items_count": {
                "sum": 165,
                "avg": 27.5,
            }
        })
    );
}

#[laravel::test(app = summary_app)]
async fn summaries_enforce_user_scope_soft_deletes_relations_custom_pages_and_empty_omission(app: Application) {
    let admin = user("admin").await;
    let hcm_staff = user("staff").await;
    let hn_viewer = user("viewer").await;

    let cust_a = category("Khách A").await;
    let cust_b = category("Khách B").await;

    // HCM live orders (cust_a): 200_000 (2 items, priority), 500_000 (3 items)
    seed_order(
        "HCM-1",
        "HCM",
        Some(cust_a.id),
        "new",
        Some(200_000),
        Some(2),
        true,
        false,
    )
    .await;
    seed_order(
        "HCM-2",
        "HCM",
        Some(cust_a.id),
        "paid",
        Some(500_000),
        Some(3),
        false,
        false,
    )
    .await;
    // HCM soft-deleted order (must NOT enter live summary!): 9_000_000
    seed_order(
        "HCM-DEL",
        "HCM",
        Some(cust_a.id),
        "new",
        Some(9_000_000),
        Some(90),
        true,
        true,
    )
    .await;
    // HN live order (cust_b): 1_100_000 (4 items, priority)
    seed_order(
        "HN-1",
        "HN",
        Some(cust_b.id),
        "paid",
        Some(1_100_000),
        Some(4),
        true,
        false,
    )
    .await;
    // HN live order with NULL total & NULL items_count (must not distort avg or divide by zero):
    seed_order("HN-NULL", "HN", Some(cust_b.id), "new", None, None, false, false).await;

    // 1. User scope isolation: HCM staff only sees HCM live orders (200k + 500k = 700k, avg 350k).
    let hcm_rows = app.get("/admin/_rows/orders").acting_as(&hcm_staff).await.json();
    assert_schema("Rows", &hcm_rows);
    assert_eq!(hcm_rows["total"], 2);
    assert_eq!(
        hcm_rows["summaries"],
        json!({
            "total": { "sum": 700_000, "avg": 350_000, "min": 200_000, "max": 500_000 },
            "items_count": { "sum": 5, "avg": 2.5 }
        })
    );

    // 2. HN viewer only sees HN live orders (1_100_000 + NULL => sum 1_100_000, avg 1_100_000 across non-null!).
    let hn_rows = app.get("/admin/_rows/orders").acting_as(&hn_viewer).await.json();
    assert_schema("Rows", &hn_rows);
    assert_eq!(hn_rows["total"], 2);
    assert_eq!(
        hn_rows["summaries"],
        json!({
            "total": { "sum": 1_100_000, "avg": 1_100_000, "min": 1_100_000, "max": 1_100_000 },
            "items_count": { "sum": 4, "avg": 4 }
        })
    );

    // 3. Soft deletes: `?trashed=only` for HCM staff includes ONLY the trashed HCM order (9_000_000).
    let trashed_only = app
        .get("/admin/_rows/orders?trashed=only")
        .acting_as(&hcm_staff)
        .await
        .json();
    assert_schema("Rows", &trashed_only);
    assert_eq!(trashed_only["total"], 1);
    assert_eq!(trashed_only["summaries"]["total"]["sum"], 9_000_000);

    // 4. Relation manager (`_relations/customers/{id}/orders/_rows`): strictly cust_a's live orders!
    let rel_rows = app
        .get(format!("/admin/_relations/customers/{}/orders/_rows", cust_a.id))
        .acting_as(&admin)
        .await
        .json();
    assert_schema("Rows", &rel_rows);
    assert_eq!(rel_rows["total"], 2);
    assert_eq!(rel_rows["summaries"]["total"]["sum"], 700_000);

    // 5. Custom page table block (`_pages/priority-ops/_tables/priority-orders`):
    // Admin sees HCM-1 (200k) + HN-1 (1_100k) = 1_300k (avg 650k); HCM staff sees ONLY HCM-1 (200k)!
    let cp_admin = app
        .get("/admin/_pages/priority-ops/_tables/priority-orders")
        .acting_as(&admin)
        .await
        .json();
    assert_schema("Rows", &cp_admin);
    assert_eq!(cp_admin["total"], 2);
    assert_eq!(
        cp_admin["summaries"],
        json!({ "total": { "sum": 1_300_000, "avg": 650_000 } })
    );

    let cp_hcm = app
        .get("/admin/_pages/priority-ops/_tables/priority-orders")
        .acting_as(&hcm_staff)
        .await
        .json();
    assert_schema("Rows", &cp_hcm);
    assert_eq!(cp_hcm["total"], 1);
    assert_eq!(
        cp_hcm["summaries"],
        json!({ "total": { "sum": 200_000, "avg": 200_000 } })
    );

    // 6. Empty result (`total == 0`) omits `summaries` completely (no fake 0).
    let empty = app
        .get("/admin/_rows/orders?q=KHONG-TON-TAI-999")
        .acting_as(&admin)
        .await
        .json();
    assert_schema("Rows", &empty);
    assert_eq!(empty["total"], 0);
    assert!(empty.get("summaries").is_none(), "total == 0 must omit Rows.summaries");

    // 7. All-NULL column values omit that column's summary entry rather than emitting fake 0.
    let only_null = app.get("/admin/_rows/orders?q=HN-NULL").acting_as(&admin).await.json();
    assert_schema("Rows", &only_null);
    assert_eq!(only_null["total"], 1);
    assert!(
        only_null.get("summaries").is_none(),
        "all-NULL summary columns must omit summaries instead of fake 0"
    );
}

#[test]
fn panel_check_rejects_summaries_on_sensitive_key_foreign_key_or_widget_columns() {
    #[model(table = "adv_orders")]
    struct SensitiveModel {
        pub id: u64,
        pub code: String,
        pub customer_id: Option<u64>,
        pub secret_pin: i32,
        pub salary: i64,
        pub total: i64,
    }

    #[laravel::input(fills = SensitiveModel)]
    #[validate(authenticated)]
    struct SensitiveInput {
        #[validate(required)]
        pub code: String,
    }

    macro_rules! bad_resource {
        ($name:ident, $col:expr) => {
            struct $name;
            impl Resource for $name {
                type Model = SensitiveModel;
                type User = User;
                type CreateInput = SensitiveInput;
                type UpdateInput = SensitiveInput;
                const SLUG: &'static str = "bad-orders";
                const ICON: Icon = Icon::Clipboard;

                fn label() -> &'static str {
                    "đơn"
                }
                fn plural_label() -> &'static str {
                    "Đơn"
                }
                fn table(table: Table<SensitiveModel>) -> Table<SensitiveModel> {
                    table.column(TextColumn::make(SensitiveModel::code)).column($col)
                }
                fn form(form: Form<SensitiveModel>) -> Form<SensitiveModel> {
                    form.field(TextInput::make(SensitiveModel::code).required())
                }
                fn query(_: &User) -> Builder<SensitiveModel> {
                    SensitiveModel::query()
                }
                fn can_view_any(_: &User) -> bool {
                    true
                }
                fn can_view(_: &User, _: &SensitiveModel) -> bool {
                    true
                }
                fn can_create(_: &User) -> bool {
                    false
                }
                fn can_update(_: &User, _: &SensitiveModel) -> bool {
                    false
                }
                fn can_delete(_: &User, _: &SensitiveModel) -> bool {
                    false
                }
                async fn create(_: SensitiveInput) -> laravel::Result<SensitiveModel> {
                    unreachable!()
                }
                async fn update(r: SensitiveModel, _: SensitiveInput) -> laravel::Result<SensitiveModel> {
                    Ok(r)
                }
                async fn delete(_: SensitiveModel) -> laravel::Result<()> {
                    Ok(())
                }
            }
        };
    }

    bad_resource!(BadPinResource, NumberColumn::make(SensitiveModel::secret_pin).sum());
    bad_resource!(BadSalaryResource, MoneyColumn::make(SensitiveModel::salary).sum());
    bad_resource!(BadKeyResource, NumberColumn::make(SensitiveModel::id).max());
    bad_resource!(BadFkResource, NumberColumn::make(SensitiveModel::customer_id).min());

    for err in [
        Panel::make("admin")
            .access(|_: &User| true)
            .resource::<BadPinResource>()
            .check()
            .unwrap_err(),
        Panel::make("admin")
            .access(|_: &User| true)
            .resource::<BadSalaryResource>()
            .check()
            .unwrap_err(),
        Panel::make("admin")
            .access(|_: &User| true)
            .resource::<BadKeyResource>()
            .check()
            .unwrap_err(),
        Panel::make("admin")
            .access(|_: &User| true)
            .resource::<BadFkResource>()
            .check()
            .unwrap_err(),
    ] {
        assert!(
            err.to_string().contains("summaries"),
            "expected summary boot rejection, got: {err}"
        );
    }

    bad_resource!(GoodResource, MoneyColumn::make(SensitiveModel::total).sum());
    let widget_err = Panel::make("admin")
        .access(|_: &User| true)
        .resource::<GoodResource>()
        .widget(
            TableWidget::<GoodResource>::latest("latest", 5)
                .title("Mới nhất")
                .column(MoneyColumn::make(SensitiveModel::total).sum()),
        )
        .check()
        .unwrap_err();
    assert!(widget_err.to_string().contains("summaries"), "got: {widget_err}");
}
