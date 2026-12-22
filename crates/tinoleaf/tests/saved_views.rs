//! Boot checks and HTTP security/integration tests for preset `TableTab` shortcuts, async
//! `GET /_tab-counts/{resource}`, and personal / team-shared `SavedViews` (`schema/v1` 1.16).

mod common;

use common::{
    Category, CategoryResource, NameInput, TestRenderer, User, assert_schema, can_use_panel, configure_with, user,
};
use laravel::db::Builder;
use laravel::model::{Column, create, model};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::{self, Date};
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

#[model(table = "adv_orders")]
pub struct ShortcutOrder {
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

struct ShortcutOrderResource;

impl Resource for ShortcutOrderResource {
    type Model = ShortcutOrder;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;

    const SLUG: &'static str = "orders";
    const ICON: Icon = Icon::Clipboard;

    fn label() -> &'static str {
        "đơn hàng"
    }

    fn plural_label() -> &'static str {
        "Đơn hàng"
    }

    fn soft_delete_column() -> Option<Column<ShortcutOrder, Option<Timestamp>>> {
        Some(ShortcutOrder::deleted_at)
    }

    fn table(table: Table<ShortcutOrder>) -> Table<ShortcutOrder> {
        table
            .customizable()
            .saved_views()
            .tab(TableTab::all("Tất cả").badge())
            .tab(
                TableTab::<ShortcutOrder, User>::make("pending", "Chờ xử lý")
                    .query(|q, _user| q.filter(ShortcutOrder::status.eq("new")))
                    .badge()
                    .badge_color(Color::Warning),
            )
            .tab(
                TableTab::<ShortcutOrder, User>::make("paid", "Đã thanh toán")
                    .query(|q, _user| q.filter(ShortcutOrder::status.eq("paid"))),
            )
            .column(
                TextColumn::make(ShortcutOrder::code)
                    .label("Mã đơn")
                    .mono()
                    .searchable()
                    .sortable(),
            )
            .column(MoneyColumn::make(ShortcutOrder::total).label("Tổng").sortable())
            .column(
                BadgeColumn::make(ShortcutOrder::status)
                    .label("Trạng thái")
                    .option("new", "Chờ xử lý", Color::Warning)
                    .option("paid", "Đã thanh toán", Color::Success),
            )
            .column(DateColumn::make(ShortcutOrder::placed_at).label("Lúc đặt").sortable())
            .column(TextColumn::make(ShortcutOrder::note).label("Ghi chú"))
            .default_hidden(["note"])
            .filter(
                SelectFilter::make(ShortcutOrder::status)
                    .label("Trạng thái")
                    .options([("new", "Chờ xử lý"), ("paid", "Đã thanh toán")]),
            )
            .filter(DateRangeFilter::make(ShortcutOrder::placed_at).label("Ngày đặt"))
            .advanced_filters()
            .default_sort(ShortcutOrder::code, SortDirection::Asc)
            .export_csv(
                CsvExport::make()
                    .filename("orders.csv")
                    .can_export(|u: &User| u.role == "admin" || u.role.starts_with("staff")),
            )
    }

    fn form(form: Form<ShortcutOrder>) -> Form<ShortcutOrder> {
        form.field(TextInput::make(ShortcutOrder::code).label("Mã đơn"))
    }

    fn query(user: &User) -> Builder<ShortcutOrder> {
        match user.role.as_str() {
            "staff_a" => ShortcutOrder::query().filter(ShortcutOrder::branch.eq("A")),
            "staff_b" => ShortcutOrder::query().filter(ShortcutOrder::branch.eq("B")),
            _ => ShortcutOrder::query(),
        }
    }

    fn can_view_any(user: &User) -> bool {
        user.role == "admin" || user.role.starts_with("staff")
    }

    fn can_view(user: &User, _record: &ShortcutOrder) -> bool {
        Self::can_view_any(user)
    }

    fn can_create(_user: &User) -> bool {
        false
    }

    fn can_update(_user: &User, _record: &ShortcutOrder) -> bool {
        false
    }

    fn can_delete(_user: &User, _record: &ShortcutOrder) -> bool {
        false
    }

    async fn create(input: NameInput) -> laravel::Result<ShortcutOrder> {
        create!(ShortcutOrder {
            code: input.name,
            branch: "A",
            status: "new",
            is_priority: false,
            placed_at: Timestamp::now(),
        })
        .await
    }

    async fn update(record: ShortcutOrder, _input: NameInput) -> laravel::Result<ShortcutOrder> {
        Ok(record)
    }

    async fn delete(record: ShortcutOrder) -> laravel::Result<()> {
        record.delete().await
    }
}

struct PlainNoTabsCategoryResource;

impl Resource for PlainNoTabsCategoryResource {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;

    const SLUG: &'static str = "categories";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        CategoryResource::label()
    }
    fn plural_label() -> &'static str {
        CategoryResource::plural_label()
    }
    fn table(table: Table<Category>) -> Table<Category> {
        table.column(TextColumn::make(Category::name).label("Tên"))
    }
    fn form(form: Form<Category>) -> Form<Category> {
        CategoryResource::form(form)
    }
    fn query(user: &User) -> Builder<Category> {
        CategoryResource::query(user)
    }
    fn can_view_any(user: &User) -> bool {
        user.role == "admin" || user.role.starts_with("staff")
    }
    fn can_view(user: &User, record: &Category) -> bool {
        CategoryResource::can_view(user, record)
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &Category) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &Category) -> bool {
        false
    }
    async fn create(input: NameInput) -> laravel::Result<Category> {
        CategoryResource::create(input).await
    }
    async fn update(record: Category, input: NameInput) -> laravel::Result<Category> {
        CategoryResource::update(record, input).await
    }
    async fn delete(record: Category) -> laravel::Result<()> {
        CategoryResource::delete(record).await
    }
}

fn can_enter_panel(u: &User) -> bool {
    u.role != "outsider"
}

fn shortcuts_app() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .timezone("Asia/Ho_Chi_Minh")
            .access(can_enter_panel)
            .saved_views(SavedViews::make().can_share(|u: &User| u.role == "admin"))
            .resource::<ShortcutOrderResource>()
            .resource::<PlainNoTabsCategoryResource>()
    });
    configure_with(provider).create()
}

fn default_deny_share_app() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .timezone("Asia/Ho_Chi_Minh")
            .access(can_enter_panel)
            .saved_views(SavedViews::make())
            .resource::<ShortcutOrderResource>()
    });
    configure_with(provider).create()
}

#[test]
fn panel_check_validates_table_tabs_and_saved_views_configuration() {
    // 1. Table enables `.saved_views()` without `Panel::saved_views(..)` -> fails at boot.
    let missing_panel_sv = Panel::make("admin")
        .access(can_use_panel)
        .resource::<ShortcutOrderResource>()
        .check();
    let err = missing_panel_sv.unwrap_err().to_string();
    assert!(err.contains("saved_views"), "unexpected error: {err}");

    // 2. Duplicate tab slugs, invalid slug, > 12 tabs, missing `.query(..)`, unknown `default_tab`.
    struct BadSlugRes;
    impl Resource for BadSlugRes {
        type Model = Category;
        type User = User;
        type CreateInput = NameInput;
        type UpdateInput = NameInput;
        const SLUG: &'static str = "cats";
        const ICON: Icon = Icon::Tag;
        fn label() -> &'static str {
            "danh mục"
        }
        fn plural_label() -> &'static str {
            "Danh mục"
        }
        fn table(table: Table<Category>) -> Table<Category> {
            table
                .column(TextColumn::make(Category::name))
                .tab(TableTab::<Category, User>::make("Bad Slug", "Sai"))
        }
        fn form(form: Form<Category>) -> Form<Category> {
            CategoryResource::form(form)
        }
        fn query(u: &User) -> Builder<Category> {
            CategoryResource::query(u)
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &Category) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            false
        }
        fn can_update(_: &User, _: &Category) -> bool {
            false
        }
        fn can_delete(_: &User, _: &Category) -> bool {
            false
        }
        async fn create(i: NameInput) -> laravel::Result<Category> {
            CategoryResource::create(i).await
        }
        async fn update(r: Category, i: NameInput) -> laravel::Result<Category> {
            CategoryResource::update(r, i).await
        }
        async fn delete(r: Category) -> laravel::Result<()> {
            CategoryResource::delete(r).await
        }
    }
    assert!(
        Panel::make("admin")
            .access(can_use_panel)
            .resource::<BadSlugRes>()
            .check()
            .is_err()
    );

    struct MissingQueryRes;
    impl Resource for MissingQueryRes {
        type Model = Category;
        type User = User;
        type CreateInput = NameInput;
        type UpdateInput = NameInput;
        const SLUG: &'static str = "cats";
        const ICON: Icon = Icon::Tag;
        fn label() -> &'static str {
            "danh mục"
        }
        fn plural_label() -> &'static str {
            "Danh mục"
        }
        fn table(table: Table<Category>) -> Table<Category> {
            table
                .column(TextColumn::make(Category::name))
                .tab(TableTab::<Category, User>::make("active", "Đang bật"))
        }
        fn form(form: Form<Category>) -> Form<Category> {
            CategoryResource::form(form)
        }
        fn query(u: &User) -> Builder<Category> {
            CategoryResource::query(u)
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &Category) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            false
        }
        fn can_update(_: &User, _: &Category) -> bool {
            false
        }
        fn can_delete(_: &User, _: &Category) -> bool {
            false
        }
        async fn create(i: NameInput) -> laravel::Result<Category> {
            CategoryResource::create(i).await
        }
        async fn update(r: Category, i: NameInput) -> laravel::Result<Category> {
            CategoryResource::update(r, i).await
        }
        async fn delete(r: Category) -> laravel::Result<()> {
            CategoryResource::delete(r).await
        }
    }
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<MissingQueryRes>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains(".query("), "expected missing query error, got: {err}");

    struct TooManyTabsRes;
    impl Resource for TooManyTabsRes {
        type Model = Category;
        type User = User;
        type CreateInput = NameInput;
        type UpdateInput = NameInput;
        const SLUG: &'static str = "cats";
        const ICON: Icon = Icon::Tag;
        fn label() -> &'static str {
            "danh mục"
        }
        fn plural_label() -> &'static str {
            "Danh mục"
        }
        fn table(mut table: Table<Category>) -> Table<Category> {
            table = table.column(TextColumn::make(Category::name));
            for i in 1..=13 {
                table =
                    table.tab(TableTab::<Category, User>::make(format!("t-{i}"), format!("Tab {i}")).query(|q, _| q));
            }
            table
        }
        fn form(form: Form<Category>) -> Form<Category> {
            CategoryResource::form(form)
        }
        fn query(u: &User) -> Builder<Category> {
            CategoryResource::query(u)
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &Category) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            false
        }
        fn can_update(_: &User, _: &Category) -> bool {
            false
        }
        fn can_delete(_: &User, _: &Category) -> bool {
            false
        }
        async fn create(i: NameInput) -> laravel::Result<Category> {
            CategoryResource::create(i).await
        }
        async fn update(r: Category, i: NameInput) -> laravel::Result<Category> {
            CategoryResource::update(r, i).await
        }
        async fn delete(r: Category) -> laravel::Result<()> {
            CategoryResource::delete(r).await
        }
    }
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<TooManyTabsRes>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("at most 12 tabs"), "expected max tabs error, got: {err}");
}

#[laravel::test(app = default_deny_share_app)]
async fn can_share_defaults_to_false_even_for_admins(app: Application) {
    let admin = user("admin").await;

    let schema = app
        .get("/admin/_schema?page=orders")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    schema.assert_ok();
    assert_schema("Page", &schema.json());
    assert_eq!(schema.json()["table"]["saved_views"], json!({ "can_share": false }));

    // Admin attempting `is_shared: true` when `can_share` was not configured receives `403` before `422` (`name: ""`).
    let forbidden = app
        .post("/admin/_views/orders")
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&admin)
        .json(json!({
            "name": "",
            "is_shared": true,
            "state": {}
        }))
        .await;
    forbidden.assert_forbidden();
}

#[laravel::test(app = shortcuts_app)]
async fn tab_counts_and_tab_filtering_respect_user_scope_and_exclude_trash(app: Application) {
    let admin = user("admin").await;
    let staff_a = user("staff_a").await;
    let staff_b = user("staff_b").await;
    let denied = user("viewer").await;

    let ts = civil::date(2026, 12, 20)
        .at(10, 0, 0, 0)
        .in_tz("Asia/Ho_Chi_Minh")
        .unwrap()
        .timestamp();

    // Branch A: 2 new, 1 paid, 1 trashed new.
    for (code, status, trashed) in [
        ("A-NEW-1", "new", false),
        ("A-NEW-2", "new", false),
        ("A-PAID-1", "paid", false),
        ("A-TRASH", "new", true),
    ] {
        create!(ShortcutOrder {
            code,
            branch: "A",
            status,
            total: Some(150_000),
            is_priority: false,
            placed_at: ts,
            deleted_at: trashed.then(Timestamp::now),
        })
        .await
        .unwrap();
    }
    // Branch B: 1 new, 2 paid.
    for (code, status) in [("B-NEW-1", "new"), ("B-PAID-1", "paid"), ("B-PAID-2", "paid")] {
        create!(ShortcutOrder {
            code,
            branch: "B",
            status,
            total: Some(250_000),
            is_priority: false,
            placed_at: ts,
        })
        .await
        .unwrap();
    }

    // Check status order on `_tab-counts`: 401 -> 404 (no badge tabs / unknown resource) -> 403 (!can_view_any).
    app.get("/admin/_tab-counts/orders")
        .header("accept", "application/json")
        .await
        .assert_unauthorized();
    app.get("/admin/_tab-counts/categories")
        .header("accept", "application/json")
        .acting_as(&denied)
        .await
        .assert_not_found();
    app.get("/admin/_tab-counts/orders")
        .header("accept", "application/json")
        .acting_as(&denied)
        .await
        .assert_forbidden();

    // `_tab-counts` counts only `badge: true` tabs (`all`, `pending`; omits `paid`), scoped to `R::query(user)` live rows!
    let a_counts = app
        .get("/admin/_tab-counts/orders")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await;
    a_counts.assert_ok();
    assert_schema("TabCountsResponse", &a_counts.json());
    assert_eq!(a_counts.json()["counts"], json!({ "all": 3, "pending": 2 }));

    let b_counts = app
        .get("/admin/_tab-counts/orders")
        .header("accept", "application/json")
        .acting_as(&staff_b)
        .await;
    b_counts.assert_ok();
    assert_eq!(b_counts.json()["counts"], json!({ "all": 3, "pending": 1 }));

    let all_counts = app
        .get("/admin/_tab-counts/orders")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    all_counts.assert_ok();
    assert_eq!(all_counts.json()["counts"], json!({ "all": 6, "pending": 3 }));

    // `?tab=pending` narrows `_rows` and `_export` within `R::query(user)`; unknown `?tab=bogus` -> 422 at `errors.tab`.
    let pending_rows = app
        .get("/admin/_rows/orders?tab=pending")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await;
    pending_rows.assert_ok();
    let pending_json = pending_rows.json();
    let codes: Vec<&str> = pending_json["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["code"].as_str().unwrap())
        .collect();
    assert_eq!(codes, ["A-NEW-1", "A-NEW-2"]);

    let csv = app
        .get("/admin/_export/orders?tab=paid")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await;
    csv.assert_ok();
    let csv_text = csv.text();
    assert!(csv_text.contains("A-PAID-1"));
    assert!(!csv_text.contains("A-NEW-1"));
    assert!(!csv_text.contains("B-PAID-1"));

    let bad_tab = app
        .get("/admin/_rows/orders?tab=unknown-slug")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await;
    bad_tab.assert_unprocessable();
    assert_schema("ValidationError", &bad_tab.json());
    assert!(bad_tab.json()["errors"].get("tab").is_some());
}

#[laravel::test(app = shortcuts_app)]
async fn saved_views_enforce_personal_isolation_403_before_422_and_viewer_row_scoping(app: Application) {
    let admin = user("admin").await;
    let staff_a = user("staff_a").await;
    let staff_b = user("staff_b").await;
    let denied = user("viewer").await;

    let ts = civil::date(2026, 12, 21)
        .at(9, 0, 0, 0)
        .in_tz("Asia/Ho_Chi_Minh")
        .unwrap()
        .timestamp();

    for (code, branch, total) in [
        ("A-80K", "A", 80_000i64),
        ("A-200K", "A", 200_000),
        ("B-90K", "B", 90_000),
        ("B-180K", "B", 180_000),
        ("B-500K", "B", 500_000),
    ] {
        create!(ShortcutOrder {
            code,
            branch,
            status: "new",
            total: Some(total),
            is_priority: false,
            placed_at: ts,
        })
        .await
        .unwrap();
    }

    // 1. Table without `.saved_views()` -> 404; user without `can_view_any` -> 403.
    app.get("/admin/_views/categories")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_not_found();
    app.get("/admin/_views/orders")
        .header("accept", "application/json")
        .acting_as(&denied)
        .await
        .assert_forbidden();

    // 2. `_schema` exposes `can_share: true` to admin and `can_share: false` to staff.
    let admin_schema = app
        .get("/admin/_schema?page=orders")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    assert_eq!(
        admin_schema.json()["table"]["saved_views"],
        json!({ "can_share": true })
    );
    assert_eq!(admin_schema.json()["table"]["default_tab"], "all");

    let staff_schema = app
        .get("/admin/_schema?page=orders")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await;
    assert_eq!(
        staff_schema.json()["table"]["saved_views"],
        json!({ "can_share": false })
    );

    // 3. Staff A creates a personal shortcut (`201`), updates it (`200`), and neither Staff B nor Admin can see,
    //    PATCH, or DELETE it (`404` across all methods!).
    let personal_created = app
        .post("/admin/_views/orders")
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&staff_a)
        .json(json!({
            "name": "  Đơn riêng của A  ",
            "is_shared": false,
            "state": {
                "tab": "pending",
                "q": "  A-  ",
                "sort": "total",
                "dir": "desc",
                "column_order": ["code", "total", "status"],
                "hidden_columns": ["note"]
            }
        }))
        .await;
    personal_created.assert_created();
    assert_schema("SavedViewItem", &personal_created.json());
    let personal_id = personal_created.json()["id"].as_str().unwrap().to_owned();
    assert_eq!(personal_created.json()["name"], "Đơn riêng của A");
    assert_eq!(personal_created.json()["is_shared"], false);
    assert_eq!(personal_created.json()["can_manage"], true);
    assert_eq!(personal_created.json()["state"]["q"], "A-");

    // Staff B and Admin do NOT see Staff A's personal shortcut in `GET /_views/orders`, and receive `404` on PATCH/DELETE.
    for other in [&staff_b, &admin] {
        let list = app
            .get("/admin/_views/orders")
            .header("accept", "application/json")
            .acting_as(other)
            .await;
        list.assert_ok();
        assert_eq!(list.json()["items"], json!([]));

        app.patch(format!("/admin/_views/orders/{personal_id}"))
            .header("accept", "application/json")
            .header("sec-fetch-site", "same-origin")
            .acting_as(other)
            .json(json!({ "name": "Chiếm quyền" }))
            .await
            .assert_not_found();

        app.delete(format!("/admin/_views/orders/{personal_id}"))
            .header("accept", "application/json")
            .header("sec-fetch-site", "same-origin")
            .acting_as(other)
            .await
            .assert_not_found();
    }

    // 4. Staff A attempting `POST` with `is_shared: true` (and invalid `name: ""`) or promoting own personal view
    //    to `is_shared: true` receives `403` BEFORE `422`!
    app.post("/admin/_views/orders")
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&staff_a)
        .json(json!({
            "name": "",
            "is_shared": true,
            "state": { "tab": "nonexistent" }
        }))
        .await
        .assert_forbidden();

    app.patch(format!("/admin/_views/orders/{personal_id}"))
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&staff_a)
        .json(json!({
            "name": "",
            "is_shared": true
        }))
        .await
        .assert_forbidden();

    // 5. Admin creates a team-shared shortcut (`Tổng >= 100.000 ₫`); Staff B cannot PATCH/DELETE it (`403` before `422`),
    //    and when Staff B applies its `state` on `_rows`, Staff B ONLY gets Branch B rows >= 100k (`B-180K`, `B-500K`).
    let shared_created = app
        .post("/admin/_views/orders")
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&admin)
        .json(json!({
            "name": "Tổng từ 100k",
            "is_shared": true,
            "state": {
                "tab": "all",
                "rules": {
                    "match": "all",
                    "rules": [{ "field": "total", "op": "gte", "value": 100_000 }]
                },
                "sort": "total",
                "dir": "asc"
            }
        }))
        .await;
    shared_created.assert_created();
    let shared_id = shared_created.json()["id"].as_str().unwrap().to_owned();

    // Ordering in GET for Staff A: shared first (`can_manage: false`), then Staff A's personal (`can_manage: true`).
    let a_list = app
        .get("/admin/_views/orders")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await;
    a_list.assert_ok();
    assert_schema("SavedViewsListResponse", &a_list.json());
    let items = a_list.json()["items"].as_array().unwrap().clone();
    assert_eq!(items.len(), 2);
    assert_eq!(items[0]["id"], shared_id);
    assert_eq!(items[0]["is_shared"], true);
    assert_eq!(items[0]["can_manage"], false);
    assert_eq!(items[1]["id"], personal_id);
    assert_eq!(items[1]["is_shared"], false);
    assert_eq!(items[1]["can_manage"], true);

    // Staff B trying to PATCH (even with invalid `name: ""`) or DELETE the shared shortcut -> `403`.
    app.patch(format!("/admin/_views/orders/{shared_id}"))
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&staff_b)
        .json(json!({ "name": "" }))
        .await
        .assert_forbidden();
    app.delete(format!("/admin/_views/orders/{shared_id}"))
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&staff_b)
        .await
        .assert_forbidden();

    // Staff B applies the shared shortcut's `state` -> strictly scoped to Branch B (`B-180K`, `B-500K`).
    let rules_str = serde_json::to_string(&items[0]["state"]["rules"]).unwrap();
    let encoded_rules: String = rules_str
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect();
    let b_rows = app
        .get(format!(
            "/admin/_rows/orders?tab=all&sort=total&dir=asc&rules={encoded_rules}"
        ))
        .header("accept", "application/json")
        .acting_as(&staff_b)
        .await;
    b_rows.assert_ok();
    let b_json = b_rows.json();
    let b_codes: Vec<&str> = b_json["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["code"].as_str().unwrap())
        .collect();
    assert_eq!(b_codes, ["B-180K", "B-500K"]);

    // Staff A renames and deletes their own personal shortcut.
    let renamed = app
        .patch(format!("/admin/_views/orders/{personal_id}"))
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&staff_a)
        .json(json!({ "name": "Đơn gấp chi nhánh A" }))
        .await;
    renamed.assert_ok();
    assert_eq!(renamed.json()["name"], "Đơn gấp chi nhánh A");

    app.delete(format!("/admin/_views/orders/{personal_id}"))
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&staff_a)
        .await
        .assert_no_content();
}

#[laravel::test(app = shortcuts_app)]
async fn saved_views_reject_invalid_state_oversized_body_and_rate_limit(app: Application) {
    let admin = user("admin").await;

    let bad_cases: Vec<(&str, Value)> = vec![
        ("empty name", json!({ "name": "   ", "is_shared": false, "state": {} })),
        (
            "name > 60 chars",
            json!({ "name": "a".repeat(61), "is_shared": false, "state": {} }),
        ),
        (
            "undeclared tab",
            json!({ "name": "X", "is_shared": false, "state": { "tab": "bogus" } }),
        ),
        (
            "q > 100 chars",
            json!({ "name": "X", "is_shared": false, "state": { "q": "a".repeat(101) } }),
        ),
        (
            "undeclared filter",
            json!({ "name": "X", "is_shared": false, "state": { "filters": { "branch": "A" } } }),
        ),
        (
            "invalid filter choice",
            json!({ "name": "X", "is_shared": false, "state": { "filters": { "status": "hacked" } } }),
        ),
        (
            "undeclared sensitive rule field",
            json!({
                "name": "X",
                "is_shared": false,
                "state": {
                    "rules": {
                        "match": "all",
                        "rules": [{ "field": "internal_secret", "op": "contains", "value": "x" }]
                    }
                }
            }),
        ),
        (
            "non-sortable column",
            json!({ "name": "X", "is_shared": false, "state": { "sort": "note" } }),
        ),
        (
            "undeclared column in column_order",
            json!({ "name": "X", "is_shared": false, "state": { "column_order": ["internal_secret"] } }),
        ),
        (
            "hiding locked primary column",
            json!({ "name": "X", "is_shared": false, "state": { "hidden_columns": ["code"] } }),
        ),
        (
            "unknown body property",
            json!({ "name": "X", "is_shared": false, "state": {}, "owner_id": "999" }),
        ),
    ];

    for (label, payload) in bad_cases {
        let res = app
            .post("/admin/_views/orders")
            .header("accept", "application/json")
            .header("sec-fetch-site", "same-origin")
            .acting_as(&admin)
            .json(payload)
            .await;
        assert_eq!(
            res.status(),
            422,
            "case `{label}` must return 422, got {}",
            res.status()
        );
        assert_schema("ValidationError", &res.json());
    }

    // Body > 16 KB -> 422.
    let huge = format!(
        "{{\"name\":\"X\",\"is_shared\":false,\"pad\":\"{}\"}}",
        "x".repeat(17_000)
    );
    let oversized = app
        .post("/admin/_views/orders")
        .header("accept", "application/json")
        .header("content-type", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&admin)
        .body(huge)
        .await;
    assert_eq!(oversized.status(), 422);

    // Rate limit: 20 write attempts/min/user (we already used 12 above, so after 8 more the 21st hits 429).
    let mut saw_429 = false;
    for i in 0..15 {
        let res = app
            .post("/admin/_views/orders")
            .header("accept", "application/json")
            .header("sec-fetch-site", "same-origin")
            .acting_as(&admin)
            .json(json!({ "name": format!("View {i}"), "is_shared": false, "state": {} }))
            .await;
        if res.status() == 429 {
            saw_429 = true;
            assert!(res.headers().get("retry-after").is_some());
            break;
        }
    }
    assert!(saw_429, "expected 429 Too Many Requests after 20 POST attempts/minute");
}
