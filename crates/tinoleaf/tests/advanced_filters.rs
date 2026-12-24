//! Phase 04 (`v1.15`): `DateRangeFilter` and sentence-based `FilterQuery` (`?rules=`) tests.

mod common;

use std::collections::BTreeSet;

use common::{NameInput, User, assert_schema, user};
use laravel::db::{Builder, Condition, raw};
use laravel::model::{Column, create, model};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::{self, Date};
use serde_json::{Value, json};
use tinoleaf::prelude::*;

#[model(table = "rel_customers")]
pub struct AdvCustomer {
    pub id: u64,
    pub name: String,
    pub branch: String,
    pub parent_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "adv_orders")]
pub struct AdvOrder {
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

struct AdvCustomerResource;

impl Resource for AdvCustomerResource {
    type Model = AdvCustomer;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "adv-customers";
    const ICON: Icon = Icon::User;

    fn label() -> &'static str {
        "khách hàng"
    }
    fn plural_label() -> &'static str {
        "Khách hàng"
    }
    fn soft_delete_column() -> Option<Column<AdvCustomer, Option<Timestamp>>> {
        Some(AdvCustomer::deleted_at)
    }
    fn table(table: Table<AdvCustomer>) -> Table<AdvCustomer> {
        table.column(TextColumn::make(AdvCustomer::name).label("Tên"))
    }
    fn form(form: Form<AdvCustomer>) -> Form<AdvCustomer> {
        form.field(TextInput::make(AdvCustomer::name).label("Tên"))
    }
    fn query(user: &User) -> Builder<AdvCustomer> {
        if user.role == "staff" {
            AdvCustomer::query().filter(AdvCustomer::branch.eq("HCM"))
        } else {
            AdvCustomer::query()
        }
    }
    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_view(user: &User, _record: &AdvCustomer) -> bool {
        Self::can_view_any(user)
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &AdvCustomer) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &AdvCustomer) -> bool {
        false
    }
    async fn create(input: NameInput) -> laravel::Result<AdvCustomer> {
        create!(AdvCustomer {
            name: input.name,
            branch: "HCM",
        })
        .await
    }
    async fn update(record: AdvCustomer, _input: NameInput) -> laravel::Result<AdvCustomer> {
        Ok(record)
    }
    async fn delete(record: AdvCustomer) -> laravel::Result<()> {
        record.delete().await
    }
}

/// `CASE` 1 answers `contains` on the note itself. `Panel::check` refuses 2 and 3, which do so on a related title and
/// on an amount.
struct AdvOrderResource<const CASE: u8 = 0>;

/// Matches the whole note or the whole code. The built-in condition would match a part of the note, and the raw `or`
/// would reach outside `query(user)` if it were not kept in a group.
fn whole_note(text: &str) -> Condition {
    assert_eq!(text, text.trim());
    assert!(!text.is_empty(), "never called without a text");
    raw!("adv_orders.note = {text} or adv_orders.code = {text}").into()
}

impl<const CASE: u8> Resource for AdvOrderResource<CASE> {
    type Model = AdvOrder;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = if CASE == 0 { "adv-orders" } else { "own-orders" };
    const ICON: Icon = Icon::Clipboard;

    fn label() -> &'static str {
        "đơn hàng"
    }
    fn plural_label() -> &'static str {
        "Đơn hàng"
    }
    fn soft_delete_column() -> Option<Column<AdvOrder, Option<Timestamp>>> {
        Some(AdvOrder::deleted_at)
    }
    fn table(table: Table<AdvOrder>) -> Table<AdvOrder> {
        let total = FilterField::money(AdvOrder::total).label("Tổng tiền");
        let note = FilterField::text(AdvOrder::note).label("Ghi chú");
        let table = match CASE {
            1 => table.advanced_filter_field(note.contains_using(whole_note)),
            2 => table.advanced_filter_field(
                FilterField::belongs_to(AdvOrder::customer_id, AdvCustomer::name).contains_using(whole_note),
            ),
            _ => table.advanced_filter_field(note),
        };
        table
            .column(TextColumn::make(AdvOrder::code).label("Mã đơn").sortable().searchable())
            .column(
                TextColumn::make(AdvOrder::customer_id)
                    .label("Khách hàng")
                    .belongs_to(AdvCustomer::name)
                    .sortable()
                    .searchable(),
            )
            .column(NumberColumn::make(AdvOrder::items_count).label("Số món").sortable())
            .column(MoneyColumn::make(AdvOrder::total).label("Tổng").sortable())
            .column(
                BadgeColumn::make(AdvOrder::status)
                    .label("Trạng thái")
                    .option("new", "Mới", Color::Warning)
                    .option("ship", "Đang giao", Color::Info)
                    .option("paid", "Đã thanh toán", Color::Success)
                    .option("cancel", "Đã huỷ", Color::Neutral),
            )
            .column(ToggleColumn::make(AdvOrder::is_priority).label("Ưu tiên"))
            .column(DateColumn::make(AdvOrder::placed_at).label("Lúc đặt").sortable())
            .column(DateColumn::make(AdvOrder::delivery_date).label("Ngày giao"))
            .filter(DateRangeFilter::make(AdvOrder::placed_at).label("Ngày đặt").presets())
            .filter(
                DateRangeFilter::make(AdvOrder::delivery_date)
                    .label("Ngày giao")
                    .min_date("2026-01-01")
                    .max_date("2026-12-31"),
            )
            .advanced_filters()
            .advanced_filter_field(if CASE == 3 {
                total.contains_using(whole_note)
            } else {
                total
            })
            .default_sort(AdvOrder::code, SortDirection::Asc)
            .action(DeleteAction)
            .action(RestoreAction)
            .export_csv(
                CsvExport::make()
                    .filename("adv-orders.csv")
                    .can_export(common::can_use_panel),
            )
    }
    fn form(form: Form<AdvOrder>) -> Form<AdvOrder> {
        form.field(TextInput::make(AdvOrder::code).label("Mã đơn"))
    }
    fn query(user: &User) -> Builder<AdvOrder> {
        if user.role == "staff" {
            AdvOrder::query().filter(AdvOrder::branch.eq("HCM"))
        } else {
            AdvOrder::query()
        }
    }
    fn can_view_any(user: &User) -> bool {
        common::can_use_panel(user)
    }
    fn can_view(user: &User, _record: &AdvOrder) -> bool {
        common::can_use_panel(user)
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &AdvOrder) -> bool {
        false
    }
    fn can_delete(user: &User, _record: &AdvOrder) -> bool {
        user.role == "admin"
    }
    fn can_restore(user: &User, _record: &AdvOrder) -> bool {
        user.role == "admin"
    }
    async fn create(input: NameInput) -> laravel::Result<AdvOrder> {
        create!(AdvOrder {
            code: input.name,
            branch: "HCM",
            status: "new",
            is_priority: false,
            placed_at: Timestamp::now(),
        })
        .await
    }
    async fn update(record: AdvOrder, _input: NameInput) -> laravel::Result<AdvOrder> {
        Ok(record)
    }
    async fn delete(record: AdvOrder) -> laravel::Result<()> {
        record.delete().await
    }
}

struct PlainOrderResource;

impl Resource for PlainOrderResource {
    type Model = common::Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "plain-categories";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "danh mục"
    }
    fn plural_label() -> &'static str {
        "Danh mục"
    }
    fn table(table: Table<common::Category>) -> Table<common::Category> {
        table.column(TextColumn::make(common::Category::name).label("Tên"))
    }
    fn form(form: Form<common::Category>) -> Form<common::Category> {
        form.field(TextInput::make(common::Category::name).label("Tên"))
    }
    fn query(_user: &User) -> Builder<common::Category> {
        common::Category::query()
    }
    fn can_view_any(user: &User) -> bool {
        common::can_use_panel(user)
    }
    fn can_view(user: &User, _record: &common::Category) -> bool {
        common::can_use_panel(user)
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &common::Category) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &common::Category) -> bool {
        false
    }
    async fn create(input: NameInput) -> laravel::Result<common::Category> {
        create!(common::Category { name: input.name }).await
    }
    async fn update(record: common::Category, _input: NameInput) -> laravel::Result<common::Category> {
        Ok(record)
    }
    async fn delete(record: common::Category) -> laravel::Result<()> {
        record.delete().await
    }
}

fn adv_app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .timezone("Asia/Ho_Chi_Minh")
            .access(common::can_use_panel)
            .resource::<AdvOrderResource>()
            .resource::<AdvCustomerResource>()
            .resource::<PlainOrderResource>()
    });
    common::configure_with(provider).create()
}

fn own_app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(own_panel::<1>);
    common::configure_with(provider).create()
}

fn own_panel<const CASE: u8>() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<AdvOrderResource<CASE>>()
        .resource::<AdvCustomerResource>()
}

fn encode(text: &str) -> String {
    text.bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => (byte as char).to_string(),
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

fn ts_hcm(year: i16, month: i8, day: i8, hour: i8, min: i8, sec: i8) -> Timestamp {
    civil::date(year, month, day)
        .at(hour, min, sec, 0)
        .in_tz("Asia/Ho_Chi_Minh")
        .unwrap()
        .timestamp()
}

async fn row_codes(app: &Application, actor: &User, query: &str) -> Vec<String> {
    let url = if query.is_empty() {
        "/admin/_rows/adv-orders".to_owned()
    } else {
        format!("/admin/_rows/adv-orders?{query}")
    };
    let res = app.get(url).header("accept", "application/json").acting_as(actor).await;
    res.assert_ok();
    let body = res.json();
    assert_schema("Rows", &body);
    body["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["code"].as_str().unwrap().to_owned())
        .collect()
}

async fn export_codes(app: &Application, actor: &User, query: &str) -> Vec<String> {
    let url = if query.is_empty() {
        "/admin/_export/adv-orders".to_owned()
    } else {
        format!("/admin/_export/adv-orders?{query}")
    };
    let res = app.get(url).header("accept", "application/json").acting_as(actor).await;
    res.assert_ok();
    let text = res.text();
    let text = text.strip_prefix('\u{FEFF}').unwrap_or(&text);
    text.lines()
        .skip(1)
        .filter(|line| !line.is_empty())
        .map(|line| line.split(',').next().unwrap().trim_matches('"').to_owned())
        .collect()
}

#[test]
fn panel_check_validates_date_range_bounds_and_advanced_filter_security() {
    struct BadRangeOrder;
    impl Resource for BadRangeOrder {
        type Model = AdvOrder;
        type User = User;
        type CreateInput = NameInput;
        type UpdateInput = NameInput;
        const SLUG: &'static str = "bad-range";
        const ICON: Icon = Icon::Clipboard;
        fn label() -> &'static str {
            "đơn"
        }
        fn plural_label() -> &'static str {
            "Đơn"
        }
        fn table(table: Table<AdvOrder>) -> Table<AdvOrder> {
            table
                .column(TextColumn::make(AdvOrder::code))
                .filter(DateRangeFilter::make(AdvOrder::placed_at).default_range("2026-12-20", "2026-12-01"))
        }
        fn form(form: Form<AdvOrder>) -> Form<AdvOrder> {
            form.field(TextInput::make(AdvOrder::code))
        }
        fn query(_: &User) -> Builder<AdvOrder> {
            AdvOrder::query()
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &AdvOrder) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            false
        }
        fn can_update(_: &User, _: &AdvOrder) -> bool {
            false
        }
        fn can_delete(_: &User, _: &AdvOrder) -> bool {
            false
        }
        async fn create(_: NameInput) -> laravel::Result<AdvOrder> {
            unreachable!()
        }
        async fn update(r: AdvOrder, _: NameInput) -> laravel::Result<AdvOrder> {
            Ok(r)
        }
        async fn delete(_: AdvOrder) -> laravel::Result<()> {
            Ok(())
        }
    }

    let err = Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<BadRangeOrder>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("default_from"), "{err}");

    struct BadFebOrder;
    impl Resource for BadFebOrder {
        type Model = AdvOrder;
        type User = User;
        type CreateInput = NameInput;
        type UpdateInput = NameInput;
        const SLUG: &'static str = "bad-feb";
        const ICON: Icon = Icon::Clipboard;
        fn label() -> &'static str {
            "đơn"
        }
        fn plural_label() -> &'static str {
            "Đơn"
        }
        fn table(table: Table<AdvOrder>) -> Table<AdvOrder> {
            table
                .column(TextColumn::make(AdvOrder::code))
                .filter(DateRangeFilter::make(AdvOrder::placed_at).min_date("2026-02-30"))
        }
        fn form(form: Form<AdvOrder>) -> Form<AdvOrder> {
            form.field(TextInput::make(AdvOrder::code))
        }
        fn query(_: &User) -> Builder<AdvOrder> {
            AdvOrder::query()
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &AdvOrder) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            false
        }
        fn can_update(_: &User, _: &AdvOrder) -> bool {
            false
        }
        fn can_delete(_: &User, _: &AdvOrder) -> bool {
            false
        }
        async fn create(_: NameInput) -> laravel::Result<AdvOrder> {
            unreachable!()
        }
        async fn update(r: AdvOrder, _: NameInput) -> laravel::Result<AdvOrder> {
            Ok(r)
        }
        async fn delete(_: AdvOrder) -> laravel::Result<()> {
            Ok(())
        }
    }

    let err = Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<BadFebOrder>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("2026-02-30"), "{err}");

    struct SensitiveAdvOrder;
    impl Resource for SensitiveAdvOrder {
        type Model = AdvOrder;
        type User = User;
        type CreateInput = NameInput;
        type UpdateInput = NameInput;
        const SLUG: &'static str = "bad-sensitive";
        const ICON: Icon = Icon::Clipboard;
        fn label() -> &'static str {
            "đơn"
        }
        fn plural_label() -> &'static str {
            "Đơn"
        }
        fn table(table: Table<AdvOrder>) -> Table<AdvOrder> {
            table
                .column(TextColumn::make(AdvOrder::code))
                .advanced_filter_field(FilterField::text(AdvOrder::internal_secret).label("Bí mật"))
        }
        fn form(form: Form<AdvOrder>) -> Form<AdvOrder> {
            form.field(TextInput::make(AdvOrder::code))
        }
        fn query(_: &User) -> Builder<AdvOrder> {
            AdvOrder::query()
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &AdvOrder) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            false
        }
        fn can_update(_: &User, _: &AdvOrder) -> bool {
            false
        }
        fn can_delete(_: &User, _: &AdvOrder) -> bool {
            false
        }
        async fn create(_: NameInput) -> laravel::Result<AdvOrder> {
            unreachable!()
        }
        async fn update(r: AdvOrder, _: NameInput) -> laravel::Result<AdvOrder> {
            Ok(r)
        }
        async fn delete(_: AdvOrder) -> laravel::Result<()> {
            Ok(())
        }
    }

    let err = Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<SensitiveAdvOrder>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("internal_secret") && err.contains("sensitive"), "{err}");
}

#[laravel::test(app = adv_app)]
async fn schema_exposes_v1_15_filters_and_gates_belongs_to_for_unauthorized_users(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;

    let admin_res = app
        .get("/admin/_schema?page=adv-orders")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    admin_res.assert_ok();
    let admin_page = admin_res.json();
    assert_schema("Page", &admin_page);
    assert_eq!(admin_page["schema"], 1);

    let adv_fields = admin_page["table"]["advanced_filters"].as_array().unwrap();
    let names: Vec<&str> = adv_fields.iter().map(|f| f["name"].as_str().unwrap()).collect();
    assert_eq!(
        names,
        [
            "code",
            "customer_id",
            "items_count",
            "total",
            "status",
            "is_priority",
            "placed_at",
            "delivery_date",
            "note",
        ]
    );
    let total_spec = adv_fields.iter().find(|f| f["name"] == "total").unwrap();
    assert_eq!(total_spec["label"], "Tổng tiền");
    assert_eq!(total_spec["kind"], "money");
    assert_eq!(total_spec["currency"], "VND");

    // `viewer` has `can_view_any = false` on `AdvCustomerResource`: `customer_id` is stripped from `_schema`.
    let viewer_res = app
        .get("/admin/_schema?page=adv-orders")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await;
    viewer_res.assert_ok();
    let viewer_page = viewer_res.json();
    assert_schema("Page", &viewer_page);
    let viewer_names: Vec<&str> = viewer_page["table"]["advanced_filters"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["name"].as_str().unwrap())
        .collect();
    assert!(!viewer_names.contains(&"customer_id"), "{viewer_names:?}");
}

#[laravel::test(app = adv_app)]
async fn date_range_filter_honors_panel_timezone_midnight_boundaries_and_open_ranges(app: Application) {
    let admin = user("admin").await;

    // Boundary timestamps in `Asia/Ho_Chi_Minh` (`UTC+7`):
    create!(AdvOrder {
        code: "O-NOV30-END",
        branch: "HCM",
        status: "new",
        is_priority: false,
        placed_at: ts_hcm(2026, 11, 30, 23, 59, 59),
        delivery_date: Some(civil::date(2026, 12, 1)),
    })
    .await
    .unwrap();
    create!(AdvOrder {
        code: "O-DEC01-START",
        branch: "HCM",
        status: "new",
        is_priority: false,
        placed_at: ts_hcm(2026, 12, 1, 0, 0, 0),
        delivery_date: Some(civil::date(2026, 12, 2)),
    })
    .await
    .unwrap();
    create!(AdvOrder {
        code: "O-DEC02-END",
        branch: "HCM",
        status: "new",
        is_priority: false,
        placed_at: ts_hcm(2026, 12, 2, 23, 59, 59),
        delivery_date: Some(civil::date(2026, 12, 5)),
    })
    .await
    .unwrap();
    create!(AdvOrder {
        code: "O-DEC03-START",
        branch: "HCM",
        status: "new",
        is_priority: false,
        placed_at: ts_hcm(2026, 12, 3, 0, 0, 0),
        delivery_date: None::<Date>,
    })
    .await
    .unwrap();

    // Closed range `2026-12-01..2026-12-02` includes exact start of Dec 1 and 23:59:59 of Dec 2.
    assert_eq!(
        row_codes(&app, &admin, "filter[placed_at]=2026-12-01..2026-12-02").await,
        ["O-DEC01-START", "O-DEC02-END"]
    );
    assert_eq!(
        export_codes(&app, &admin, "filter[placed_at]=2026-12-01..2026-12-02").await,
        ["O-DEC01-START", "O-DEC02-END"]
    );

    // Open upper bound `2026-12-02..`
    assert_eq!(
        row_codes(&app, &admin, "filter[placed_at]=2026-12-02..").await,
        ["O-DEC02-END", "O-DEC03-START"]
    );

    // Open lower bound `..2026-12-01` (sorted by `code` ASC: `'D' < 'N'`).
    assert_eq!(
        row_codes(&app, &admin, "filter[placed_at]=..2026-12-01").await,
        ["O-DEC01-START", "O-NOV30-END"]
    );

    // Blank and `..` are ignored.
    assert_eq!(row_codes(&app, &admin, "filter[placed_at]=").await.len(), 4);
    assert_eq!(row_codes(&app, &admin, "filter[placed_at]=..").await.len(), 4);

    // Pure `Date` column `delivery_date` range.
    assert_eq!(
        row_codes(&app, &admin, "filter[delivery_date]=2026-12-01..2026-12-02").await,
        ["O-DEC01-START", "O-NOV30-END"]
    );

    // Invalid ranges -> 422 at `filter.<name>`.
    for bad in [
        "filter[placed_at]=2026-12-05..2026-12-01",
        "filter[placed_at]=2026-02-30..2026-03-01",
        "filter[placed_at]=2026-12-01",
        "filter[placed_at]=not-a-date..2026-12-01",
    ] {
        let res = app
            .get(format!("/admin/_rows/adv-orders?{bad}"))
            .header("accept", "application/json")
            .acting_as(&admin)
            .await;
        res.assert_status(422);
        let body: Value = res.json();
        assert!(body["errors"]["filter.placed_at"].is_array(), "{bad} -> {body}");
    }

    // `min_date` / `max_date` out-of-bounds -> 422 at `filter.delivery_date`.
    let out_of_min = app
        .get("/admin/_rows/adv-orders?filter[delivery_date]=2025-12-31..2026-01-10")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    out_of_min.assert_status(422);
    assert!(out_of_min.json()["errors"]["filter.delivery_date"].is_array());
}

#[laravel::test(app = adv_app)]
async fn filter_query_evaluates_all_and_any_rules_and_matches_csv_export(app: Application) {
    let admin = user("admin").await;
    let mai = create!(AdvCustomer {
        name: "Đặng Thị Mai",
        branch: "HCM",
    })
    .await
    .unwrap();
    let an = create!(AdvCustomer {
        name: "Nguyễn Văn An",
        branch: "HCM",
    })
    .await
    .unwrap();
    let trashed_cust = create!(AdvCustomer {
        name: "Khách đã xóa",
        branch: "HCM",
        deleted_at: Some(Timestamp::now()),
    })
    .await
    .unwrap();

    create!(AdvOrder {
        code: "ORD-1",
        branch: "HCM",
        customer_id: Some(mai.id),
        status: "new",
        total: Some(550_000),
        items_count: Some(3),
        is_priority: true,
        placed_at: ts_hcm(2026, 12, 10, 9, 30, 0),
        delivery_date: Some(civil::date(2026, 12, 11)),
        note: Some("Giao gấp buổi sáng".to_owned()),
    })
    .await
    .unwrap();

    create!(AdvOrder {
        code: "ORD-2",
        branch: "HCM",
        customer_id: Some(an.id),
        status: "paid",
        total: Some(250_000),
        items_count: Some(1),
        is_priority: false,
        placed_at: ts_hcm(2026, 12, 12, 22, 15, 0),
        delivery_date: None::<Date>,
        note: Some(String::new()),
    })
    .await
    .unwrap();

    create!(AdvOrder {
        code: "ORD-3",
        branch: "HCM",
        customer_id: Some(trashed_cust.id),
        status: "ship",
        total: None::<i64>,
        items_count: None::<i32>,
        is_priority: false,
        placed_at: ts_hcm(2026, 12, 15, 14, 0, 0),
        delivery_date: None::<Date>,
        note: None::<String>,
    })
    .await
    .unwrap();

    // `match: "all"`: money >= 200_000 AND accentless `contains` on note ("giao gap") AND belongs_to customer ("dang thi").
    let all_rules = json!({
        "match": "all",
        "rules": [
            { "field": "total", "op": "between", "value": 200_000, "value_to": 600_000 },
            { "field": "note", "op": "contains", "value": "giao gap" },
            { "field": "customer_id", "op": "contains", "value": "dang thi" },
            { "field": "is_priority", "op": "eq", "value": true }
        ]
    })
    .to_string();
    let q_all = format!("rules={}", encode(&all_rules));
    assert_eq!(row_codes(&app, &admin, &q_all).await, ["ORD-1"]);
    assert_eq!(export_codes(&app, &admin, &q_all).await, ["ORD-1"]);

    // `is_empty` on plain `text` catches BOTH `""` (`ORD-2`) and `NULL` (`ORD-3`).
    let empty_note = json!({
        "match": "all",
        "rules": [{ "field": "note", "op": "is_empty" }]
    })
    .to_string();
    assert_eq!(
        row_codes(&app, &admin, &format!("rules={}", encode(&empty_note))).await,
        ["ORD-2", "ORD-3"]
    );

    // `is_empty` on `money`, `number`, `date`, and `belongs_to` (where `ORD-3` points to a soft-deleted customer).
    for field in ["total", "items_count", "customer_id"] {
        let q = json!({
            "match": "all",
            "rules": [{ "field": field, "op": "is_empty" }]
        })
        .to_string();
        assert_eq!(
            row_codes(&app, &admin, &format!("rules={}", encode(&q))).await,
            ["ORD-3"],
            "is_empty on `{field}`"
        );
    }

    // `match: "any"` combining date `eq` (entire local day 2026-12-12 in HCM) OR status `eq` "ship".
    let any_rules = json!({
        "match": "any",
        "rules": [
            { "field": "placed_at", "op": "eq", "value": "2026-12-12" },
            { "field": "status", "op": "eq", "value": "ship" }
        ]
    })
    .to_string();
    let q_any = format!("rules={}", encode(&any_rules));
    assert_eq!(row_codes(&app, &admin, &q_any).await, ["ORD-2", "ORD-3"]);
    assert_eq!(export_codes(&app, &admin, &q_any).await, ["ORD-2", "ORD-3"]);
}

#[laravel::test(app = adv_app)]
async fn rules_relative_to_today_follow_midnight_in_the_panels_timezone(app: Application) {
    let admin = user("admin").await;
    for (code, placed_at, delivery_date) in [
        (
            "A-DAY-BEFORE",
            ts_hcm(2026, 12, 23, 23, 59, 59),
            Some(civil::date(2026, 12, 23)),
        ),
        (
            "B-DAY-START",
            ts_hcm(2026, 12, 24, 0, 0, 0),
            Some(civil::date(2026, 12, 24)),
        ),
        (
            "C-DAY-END",
            ts_hcm(2026, 12, 24, 23, 59, 59),
            Some(civil::date(2026, 12, 24)),
        ),
        (
            "D-SEVEN-DAYS",
            ts_hcm(2026, 12, 31, 23, 59, 59),
            Some(civil::date(2026, 12, 31)),
        ),
        (
            "E-EIGHT-DAYS",
            ts_hcm(2027, 1, 1, 0, 0, 0),
            Some(civil::date(2027, 1, 1)),
        ),
        ("F-NO-DELIVERY", ts_hcm(2026, 12, 1, 9, 0, 0), None),
    ] {
        create!(AdvOrder {
            code: code,
            branch: "HCM",
            status: "new",
            is_priority: false,
            placed_at: placed_at,
            delivery_date: delivery_date,
        })
        .await
        .unwrap();
    }
    let rules = |rule: Value| {
        format!(
            "rules={}",
            encode(&json!({ "match": "all", "rules": [rule] }).to_string())
        )
    };
    let codes = async |rule: Value| -> String {
        let codes = row_codes(&app, &admin, &rules(rule)).await;
        codes.iter().map(|code| &code[..1]).collect()
    };

    // 01:30 on 24/12 in Vietnam, still 23/12 in UTC.
    app.travel_to(ts_hcm(2026, 12, 24, 1, 30, 0));
    for (field, past) in [("placed_at", "AF"), ("delivery_date", "A")] {
        assert_eq!(codes(json!({ "field": field, "op": "today" })).await, "BC", "{field}");
        assert_eq!(codes(json!({ "field": field, "op": "past" })).await, past, "{field}");
        assert_eq!(
            codes(json!({ "field": field, "op": "upcoming" })).await,
            "BCDE",
            "{field}"
        );
        assert_eq!(
            codes(json!({ "field": field, "op": "next_days", "value": 7 })).await,
            "BCD",
            "{field}"
        );
        assert_eq!(
            codes(json!({ "field": field, "op": "next_days", "value": 8 })).await,
            "BCDE",
            "{field}"
        );
    }
    assert_eq!(
        export_codes(&app, &admin, &rules(json!({ "field": "placed_at", "op": "today" }))).await,
        ["B-DAY-START", "C-DAY-END"]
    );

    // One second before that midnight, on the same UTC day, today is 23/12.
    app.travel_to(ts_hcm(2026, 12, 23, 23, 59, 59));
    for field in ["placed_at", "delivery_date"] {
        assert_eq!(codes(json!({ "field": field, "op": "today" })).await, "A", "{field}");
        assert_eq!(
            codes(json!({ "field": field, "op": "next_days", "value": 1 })).await,
            "ABC",
            "{field}"
        );
    }

    for bad in [
        json!({ "field": "placed_at", "op": "next_days" }),
        json!({ "field": "placed_at", "op": "next_days", "value": 0 }),
        json!({ "field": "placed_at", "op": "next_days", "value": -7 }),
        json!({ "field": "placed_at", "op": "next_days", "value": 1.5 }),
        json!({ "field": "placed_at", "op": "next_days", "value": 3651 }),
        json!({ "field": "placed_at", "op": "next_days", "value": "2026-12-24" }),
        json!({ "field": "placed_at", "op": "next_days", "value": 1, "value_to": 2 }),
        json!({ "field": "placed_at", "op": "today", "value": "2026-12-24" }),
        json!({ "field": "total", "op": "next_days", "value": 7 }),
        json!({ "field": "items_count", "op": "next_days", "value": 7 }),
        json!({ "field": "items_count", "op": "today" }),
        json!({ "field": "note", "op": "past" }),
        json!({ "field": "status", "op": "upcoming" }),
        json!({ "field": "is_priority", "op": "today" }),
    ] {
        let response = app
            .get(format!("/admin/_rows/adv-orders?{}", rules(bad.clone())))
            .header("accept", "application/json")
            .acting_as(&admin)
            .await;
        response.assert_status(422);
        assert!(response.json()["errors"]["rules"].is_array(), "{bad}");
    }
}

#[laravel::test(app = adv_app)]
async fn security_any_match_never_escapes_resource_scope_or_soft_deletes_and_rejects_bad_rules(app: Application) {
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let admin = user("admin").await;

    create!(AdvOrder {
        code: "HCM-LIVE",
        branch: "HCM",
        status: "new",
        total: Some(100_000),
        is_priority: false,
        placed_at: ts_hcm(2026, 12, 10, 10, 0, 0),
        internal_secret: Some("top-secret".to_owned()),
    })
    .await
    .unwrap();
    create!(AdvOrder {
        code: "HCM-TRASHED",
        branch: "HCM",
        status: "new",
        total: Some(100_000),
        is_priority: false,
        placed_at: ts_hcm(2026, 12, 10, 11, 0, 0),
        deleted_at: Some(Timestamp::now()),
    })
    .await
    .unwrap();
    create!(AdvOrder {
        code: "HN-OTHER-BRANCH",
        branch: "HN",
        status: "new",
        total: Some(100_000),
        is_priority: false,
        placed_at: ts_hcm(2026, 12, 10, 12, 0, 0),
    })
    .await
    .unwrap();

    // Broad `OR` query (`status = new OR total >= 0`) executed by `staff` (scoped to `branch = "HCM"`):
    // MUST return ONLY `HCM-LIVE`, never `HN-OTHER-BRANCH` or `HCM-TRASHED`!
    let broad_or = json!({
        "match": "any",
        "rules": [
            { "field": "status", "op": "eq", "value": "new" },
            { "field": "total", "op": "gte", "value": 0 }
        ]
    })
    .to_string();
    let q_broad = format!("rules={}", encode(&broad_or));
    assert_eq!(row_codes(&app, &staff, &q_broad).await, ["HCM-LIVE"]);
    assert_eq!(export_codes(&app, &staff, &q_broad).await, ["HCM-LIVE"]);

    // `viewer` cannot view `AdvCustomerResource`: filtering on `customer_id` MUST fail with `422`.
    let rel_probe = json!({
        "match": "all",
        "rules": [{ "field": "customer_id", "op": "contains", "value": "Mai" }]
    })
    .to_string();
    let viewer_res = app
        .get(format!("/admin/_rows/adv-orders?rules={}", encode(&rel_probe)))
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await;
    viewer_res.assert_status(422);
    assert!(viewer_res.json()["errors"]["rules"].is_array());

    // Undeclared / sensitive fields, bad operators, > 10 rules, > 200 char value, > 2048 bytes -> 422 on `rules`.
    let eleven_rules: Vec<Value> = (0..11)
        .map(|_| json!({ "field": "status", "op": "eq", "value": "new" }))
        .collect();
    let long_value = "a".repeat(201);
    let oversized_json = format!(
        "{{\"match\":\"all\",\"rules\":[{{\"field\":\"note\",\"op\":\"eq\",\"value\":\"{}\"}}]}}",
        "x".repeat(2050)
    );

    let invalid_payloads = vec![
        // Undeclared / sensitive field
        json!({ "match": "all", "rules": [{ "field": "internal_secret", "op": "contains", "value": "secret" }] })
            .to_string(),
        json!({ "match": "all", "rules": [{ "field": "deleted_at", "op": "is_not_empty" }] }).to_string(),
        // Operator not allowed for field kind
        json!({ "match": "all", "rules": [{ "field": "total", "op": "contains", "value": "100" }] }).to_string(),
        json!({ "match": "all", "rules": [{ "field": "is_priority", "op": "neq", "value": true }] }).to_string(),
        // Select option not in allowlist
        json!({ "match": "all", "rules": [{ "field": "status", "op": "eq", "value": "archived" }] }).to_string(),
        // `between` missing `value_to` or `value > value_to`
        json!({ "match": "all", "rules": [{ "field": "total", "op": "between", "value": 500, "value_to": 100 }] })
            .to_string(),
        // > 10 rules
        json!({ "match": "all", "rules": eleven_rules }).to_string(),
        // > 200 chars in string value
        json!({ "match": "all", "rules": [{ "field": "note", "op": "eq", "value": long_value }] }).to_string(),
        // > 2048 bytes payload
        oversized_json,
    ];

    for payload in invalid_payloads {
        let res = app
            .get(format!("/admin/_rows/adv-orders?rules={}", encode(&payload)))
            .header("accept", "application/json")
            .acting_as(&admin)
            .await;
        res.assert_status(422);
        assert!(res.json()["errors"]["rules"].is_array(), "payload: {payload}");
    }

    // Sending `rules` to a table that did NOT enable `advanced_filters` -> 422 on `rules`.
    let plain_rules = json!({
        "match": "all",
        "rules": [{ "field": "name", "op": "contains", "value": "a" }]
    })
    .to_string();
    let plain_res = app
        .get(format!("/admin/_rows/plain-categories?rules={}", encode(&plain_rules)))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    plain_res.assert_status(422);
    assert!(plain_res.json()["errors"]["rules"].is_array());

    // Sanity check: live codes set for admin is `{HCM-LIVE, HN-OTHER-BRANCH}`.
    let admin_set: BTreeSet<String> = row_codes(&app, &admin, "").await.into_iter().collect();
    assert_eq!(
        admin_set,
        BTreeSet::from(["HCM-LIVE".to_owned(), "HN-OTHER-BRANCH".to_owned()])
    );
}

#[test]
fn panel_check_keeps_contains_using_to_plain_text_fields() {
    own_panel::<1>().check().unwrap();
    for (error, name) in [
        (own_panel::<2>().check().unwrap_err().to_string(), "`customer_id`"),
        (own_panel::<3>().check().unwrap_err().to_string(), "`total`"),
    ] {
        assert!(error.contains("contains_using") && error.contains(name), "{error}");
    }
}

#[laravel::test(app = own_app)]
async fn contains_using_answers_contains_with_the_condition_of_the_app(app: Application) {
    async fn codes(app: &Application, actor: &User, path: &str, rules: Value) -> Vec<String> {
        let rules = encode(&rules.to_string());
        let res = app
            .get(format!("/admin/{path}/own-orders?rules={rules}"))
            .header("accept", "application/json")
            .acting_as(actor)
            .await;
        res.assert_ok();
        if path == "_export" {
            return res.text().lines().skip(1).map(|line| line[..1].to_owned()).collect();
        }
        let rows = res.json()["data"].as_array().unwrap().clone();
        rows.iter()
            .map(|row| row["code"].as_str().unwrap().to_owned())
            .collect()
    }
    let note =
        |op: &str, value: &str| json!({ "match": "all", "rules": [{ "field": "note", "op": op, "value": value }] });

    let admin = user("admin").await;
    let staff = user("staff").await;
    let special = r"100%_ 'giảm' \ {text} ?";
    for (code, branch, text) in [
        ("A", "HCM", Some("Giao gấp buổi sáng")),
        ("B", "HCM", Some("Giao gấp")),
        ("C", "HCM", Some("")),
        ("D", "HCM", None),
        ("E", "HCM", Some(special)),
        ("F", "HCM", Some("100 cái giảm")),
        ("G", "HN", Some("Giao gấp")),
    ] {
        create!(AdvOrder {
            code: code,
            branch: branch,
            status: "new",
            is_priority: false,
            placed_at: ts_hcm(2026, 12, 10, 9, 30, 0),
            note: text.map(str::to_owned),
        })
        .await
        .unwrap();
    }

    // The condition of the app, not a part of the text, trimmed, in rows and in the CSV file; blank notes never match.
    for path in ["_rows", "_export"] {
        assert_eq!(
            codes(&app, &admin, path, note("contains", "  Giao gấp ")).await,
            ["B", "G"],
            "{path}"
        );
    }
    assert!(codes(&app, &admin, "_rows", note("contains", "gấp")).await.is_empty());
    // Special characters arrive as typed and are bound.
    assert_eq!(codes(&app, &admin, "_rows", note("contains", special)).await, ["E"]);
    assert!(codes(&app, &admin, "_rows", note("contains", "%")).await.is_empty());
    // Its `or` stays inside `query(user)` and inside its own rule.
    assert_eq!(codes(&app, &staff, "_rows", note("contains", "Giao gấp")).await, ["B"]);
    let two = |mode: &str| {
        json!({ "match": mode, "rules": [
            { "field": "note", "op": "contains", "value": "Giao gấp" },
            { "field": "code", "op": "eq", "value": "A" }
        ]})
    };
    assert_eq!(codes(&app, &staff, "_rows", two("any")).await, ["A", "B"]);
    assert!(codes(&app, &staff, "_rows", two("all")).await.is_empty());

    // The other operators are the usual ones, and "is not" keeps the blank rows.
    assert_eq!(codes(&app, &admin, "_rows", note("eq", "Giao gấp")).await, ["B", "G"]);
    assert_eq!(
        codes(&app, &admin, "_rows", note("neq", "Giao gấp")).await,
        ["A", "C", "D", "E", "F"]
    );
    let empty = json!({ "match": "all", "rules": [{ "field": "note", "op": "is_empty" }] });
    assert_eq!(codes(&app, &admin, "_rows", empty).await, ["C", "D"]);

    let blank = encode(&note("contains", "   ").to_string());
    app.get(format!("/admin/_rows/own-orders?rules={blank}"))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_status(422);
}
