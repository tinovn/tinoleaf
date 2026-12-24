//! Integration and boot-check tests for schema v1.7 / Tinoleaf 0.2.1 server features:
//! 1. `TextColumn::limit(n)`
//! 2. Conditional field locking (`disabled_when`)
//! 3. `JsonInput` & `JsonEntry` (SQLite, PostgreSQL, MySQL)
//! 4. `SelectFilter::default` / `TernaryFilter::default` and empty `filter[name]=`
//! 5. `TableWidget::query` narrowing + isolated 500
//! 6. `Resource::HIDDEN_IN_NAVIGATION`

mod common;

use std::sync::atomic::{AtomicUsize, Ordering};

use laravel::db::{Builder, Json as DbJson, col};
use laravel::model::{BelongsToMany, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{TestRenderer, User, assert_schema, can_use_panel, configure_with, user};

static HIDDEN_BADGE_CALLS: AtomicUsize = AtomicUsize::new(0);

#[model(table = "v17_items")]
pub struct V17Item {
    pub id: u64,
    pub name: String,
    pub status: String,
    pub note: Option<String>,
    pub on_sale: bool,
    pub sale_price: Option<i64>,
    pub promo_code: Option<String>,
    pub specs: Option<Value>,
    pub raw_json: Option<String>,
    pub required_json: Option<String>,
    pub locked_flag: bool,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "v17_items")]
pub struct V17WrappedItem {
    pub id: u64,
    pub name: String,
    pub specs: Option<DbJson<Value>>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = V17Item)]
#[validate(authenticated)]
pub struct CreateV17Item {
    #[validate(required)]
    pub name: String,
    #[serde(default = "default_status")]
    pub status: String,
    pub note: Option<String>,
    #[serde(default)]
    pub on_sale: bool,
    #[validate(min_value(1000))]
    pub sale_price: Option<i64>,
    pub promo_code: Option<String>,
    pub specs: Option<Value>,
    pub raw_json: Option<String>,
    #[validate(required)]
    pub required_json: Option<String>,
    #[serde(default)]
    pub locked_flag: bool,
}

fn default_status() -> String {
    "active".to_owned()
}

#[laravel::input(fills = V17Item)]
#[validate(authenticated)]
pub struct UpdateV17Item {
    #[validate(required)]
    pub name: Sometimes<String>,
    pub status: Sometimes<String>,
    pub note: Sometimes<Option<String>>,
    pub on_sale: Sometimes<bool>,
    #[validate(min_value(1000))]
    pub sale_price: Sometimes<Option<i64>>,
    pub promo_code: Sometimes<Option<String>>,
    pub specs: Sometimes<Option<Value>>,
    pub raw_json: Sometimes<Option<String>>,
    #[validate(required)]
    pub required_json: Sometimes<Option<String>>,
    pub locked_flag: Sometimes<bool>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct WrappedInput {
    #[validate(required)]
    pub name: String,
    pub specs: Option<Value>,
}

fn is_admin(user: &User) -> bool {
    user.role == "admin"
}

fn can_write(user: &User) -> bool {
    matches!(user.role.as_str(), "admin" | "staff")
}

struct V17ItemResource;

impl Resource for V17ItemResource {
    type Model = V17Item;
    type User = User;
    type CreateInput = CreateV17Item;
    type UpdateInput = UpdateV17Item;

    const SLUG: &'static str = "v17-items";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mục v1.7"
    }

    fn plural_label() -> &'static str {
        "Mục v1.7"
    }

    fn table(table: Table<V17Item>) -> Table<V17Item> {
        table
            .column(TextColumn::make(V17Item::name).label("Tên").sortable().searchable())
            .column(TextColumn::make(V17Item::note).label("Ghi chú").limit(20))
            .column(
                BadgeColumn::make(V17Item::status)
                    .label("Trạng thái")
                    .option("active", "Đang bán", Color::Success)
                    .option("paused", "Tạm dừng", Color::Warning)
                    .option("archived", "Ngừng bán", Color::Neutral),
            )
            .column(ToggleColumn::make(V17Item::on_sale).label("Khuyến mãi"))
            .filter(
                SelectFilter::make(V17Item::status)
                    .label("Trạng thái")
                    .options([
                        ("active", "Đang bán"),
                        ("paused", "Tạm dừng"),
                        ("archived", "Ngừng bán"),
                    ])
                    .default("active"),
            )
            .filter(TernaryFilter::make(V17Item::on_sale).label("Khuyến mãi").default(true))
            .export_csv(CsvExport::make().can_export(can_use_panel))
            .action(ViewAction)
            .action(EditAction)
    }

    fn form(form: Form<V17Item>) -> Form<V17Item> {
        form.columns(2)
            .section(
                Section::make("Cơ bản")
                    .field(TextInput::make(V17Item::name).label("Tên").required())
                    .field(
                        Select::make(V17Item::status)
                            .label("Trạng thái")
                            .options([
                                ("active", "Đang bán"),
                                ("paused", "Tạm dừng"),
                                ("archived", "Ngừng bán"),
                            ])
                            .default("active"),
                    )
                    .field(Textarea::make(V17Item::note).label("Ghi chú"))
                    .field(Toggle::make(V17Item::on_sale).label("Khuyến mãi").default(false))
                    .field(
                        MoneyInput::make(V17Item::sale_price)
                            .label("Giá khuyến mãi")
                            .disabled_when(When::eq(V17Item::on_sale, false)),
                    )
                    .field(
                        TextInput::make(V17Item::promo_code)
                            .label("Mã ưu đãi")
                            .default("DEFAULT-CODE")
                            .disabled_when(When::eq(V17Item::on_sale, false)),
                    )
                    .field(
                        Toggle::make(V17Item::locked_flag)
                            .label("Khoá cứng")
                            .disabled()
                            .default(false),
                    ),
            )
            .section(
                Section::make("JSON")
                    .field(
                        JsonInput::make(V17Item::specs)
                            .label("Thuộc tính JSON")
                            .rows(8)
                            .disabled_when(When::eq(V17Item::locked_flag, true)),
                    )
                    .field(JsonInput::make(V17Item::raw_json).label("JSON dạng chữ").rows(6))
                    .field(
                        JsonInput::make(V17Item::required_json)
                            .label("JSON bắt buộc")
                            .required()
                            .rows(4),
                    ),
            )
    }

    fn infolist(infolist: Infolist<V17Item>) -> Infolist<V17Item> {
        infolist.section(
            InfolistSection::make("Chi tiết")
                .entry(TextEntry::make(V17Item::name).label("Tên"))
                .entry(
                    JsonEntry::make(V17Item::specs)
                        .label("Thuộc tính JSON")
                        .column_span_full()
                        .placeholder("Chưa có"),
                )
                .entry(JsonEntry::make(V17Item::raw_json).label("JSON dạng chữ")),
        )
    }

    fn soft_delete_column() -> Option<laravel::model::Column<V17Item, Option<Timestamp>>> {
        Some(V17Item::deleted_at)
    }

    fn query(user: &User) -> Builder<V17Item> {
        if is_admin(user) || user.role == "viewer" {
            V17Item::query()
        } else {
            V17Item::query().filter(V17Item::owner_id.eq(user.id))
        }
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(_: &User, _: &V17Item) -> bool {
        true
    }

    fn can_create(user: &User) -> bool {
        can_write(user)
    }

    fn can_update(user: &User, _: &V17Item) -> bool {
        can_write(user)
    }

    fn can_delete(user: &User, _: &V17Item) -> bool {
        is_admin(user)
    }

    async fn create(input: CreateV17Item) -> laravel::Result<V17Item> {
        create!(V17Item { ..input }).await
    }

    async fn update(mut record: V17Item, input: UpdateV17Item) -> laravel::Result<V17Item> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: V17Item) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

struct HiddenResource;

impl Resource for HiddenResource {
    type Model = common::Category;
    type User = User;
    type CreateInput = common::NameInput;
    type UpdateInput = common::NameInput;

    const SLUG: &'static str = "hidden-cats";
    const ICON: Icon = Icon::Tag;
    const HIDDEN_IN_NAVIGATION: bool = true;

    fn label() -> &'static str {
        "danh mục ẩn"
    }

    fn plural_label() -> &'static str {
        "Danh mục ẩn"
    }

    fn table(table: Table<common::Category>) -> Table<common::Category> {
        table.column(TextColumn::make(common::Category::name).label("Tên"))
    }

    fn form(form: Form<common::Category>) -> Form<common::Category> {
        form.field(TextInput::make(common::Category::name).label("Tên").required())
    }

    fn query(_: &User) -> Builder<common::Category> {
        common::Category::query()
    }

    fn can_view_any(user: &User) -> bool {
        is_admin(user)
    }

    fn can_view(user: &User, _: &common::Category) -> bool {
        is_admin(user)
    }

    fn can_create(user: &User) -> bool {
        is_admin(user)
    }

    fn can_update(user: &User, _: &common::Category) -> bool {
        is_admin(user)
    }

    fn can_delete(user: &User, _: &common::Category) -> bool {
        is_admin(user)
    }

    async fn navigation_badge(_: &User) -> laravel::Result<Option<u64>> {
        HIDDEN_BADGE_CALLS.fetch_add(1, Ordering::SeqCst);
        Ok(Some(99))
    }

    async fn create(input: common::NameInput) -> laravel::Result<common::Category> {
        create!(common::Category { name: input.name }).await
    }

    async fn update(mut record: common::Category, input: common::NameInput) -> laravel::Result<common::Category> {
        update!(record { name: input.name }).await?;
        Ok(record)
    }

    async fn delete(record: common::Category) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

struct WrappedJsonResource;

impl Resource for WrappedJsonResource {
    type Model = V17WrappedItem;
    type User = User;
    type CreateInput = WrappedInput;
    type UpdateInput = WrappedInput;

    const SLUG: &'static str = "wrapped-json";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mục bọc"
    }

    fn plural_label() -> &'static str {
        "Mục bọc"
    }

    fn table(table: Table<V17WrappedItem>) -> Table<V17WrappedItem> {
        table.column(TextColumn::make(V17WrappedItem::name).label("Tên"))
    }

    fn form(form: Form<V17WrappedItem>) -> Form<V17WrappedItem> {
        form.field(TextInput::make(V17WrappedItem::name).required())
            .field(JsonInput::make(V17WrappedItem::specs).rows(6))
    }

    fn infolist(infolist: Infolist<V17WrappedItem>) -> Infolist<V17WrappedItem> {
        infolist.entry(JsonEntry::make(V17WrappedItem::specs))
    }

    fn query(_: &User) -> Builder<V17WrappedItem> {
        V17WrappedItem::query()
    }

    fn can_view_any(user: &User) -> bool {
        is_admin(user)
    }

    fn can_view(user: &User, _: &V17WrappedItem) -> bool {
        is_admin(user)
    }

    fn can_create(user: &User) -> bool {
        is_admin(user)
    }

    fn can_update(user: &User, _: &V17WrappedItem) -> bool {
        is_admin(user)
    }

    fn can_delete(user: &User, _: &V17WrappedItem) -> bool {
        is_admin(user)
    }

    async fn create(input: WrappedInput) -> laravel::Result<V17WrappedItem> {
        create!(V17WrappedItem {
            name: input.name,
            specs: input.specs.map(DbJson),
        })
        .await
    }

    async fn update(mut record: V17WrappedItem, input: WrappedInput) -> laravel::Result<V17WrappedItem> {
        update!(record {
            name: input.name,
            specs: input.specs.map(DbJson),
        })
        .await?;
        Ok(record)
    }

    async fn delete(record: V17WrappedItem) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn panel_vi() -> Panel<User> {
    Panel::<User>::make("v17")
        .path("/v17")
        .brand("Test v1.7")
        .locale(Locale::Vi)
        .access(can_use_panel)
        .navigation_group("Nội dung")
        .resource::<V17ItemResource>()
        .navigation_group("Nhóm ẩn hoàn toàn")
        .resource::<HiddenResource>()
        .widget(
            TableWidget::<V17ItemResource>::latest("paused-items", 5)
                .title("Mục tạm dừng")
                .column(TextColumn::make(V17Item::name).label("Tên"))
                .column(TextColumn::make(V17Item::note).label("Ghi chú").limit(15))
                .query(|q, _user| q.filter(V17Item::status.eq("paused"))),
        )
        .widget(
            TableWidget::<V17ItemResource>::latest("or-items", 10)
                .title("Tạm dừng hoặc ngừng bán")
                .column(TextColumn::make(V17Item::name).label("Tên"))
                .query(|q, _user| q.filter(V17Item::status.eq("paused") | V17Item::status.eq("archived"))),
        )
        .widget(
            TableWidget::<V17ItemResource>::latest("broken-query", 5)
                .title("Widget lỗi")
                .column(TextColumn::make(V17Item::name).label("Tên"))
                .query(|q, _user| q.filter(col("nonexistent_column_xyz").eq(1))),
        )
}

fn panel_en() -> Panel<User> {
    Panel::<User>::make("v17-en")
        .path("/v17-en")
        .brand("Test v1.7 EN")
        .locale(Locale::En)
        .access(can_use_panel)
        .resource::<V17ItemResource>()
}

fn panel_wrapped() -> Panel<User> {
    Panel::<User>::make("wrapped")
        .path("/wrapped")
        .brand("Wrapped")
        .locale(Locale::Vi)
        .access(can_use_panel)
        .resource::<WrappedJsonResource>()
}

fn app() -> Application {
    configure_with(
        TinoleafServiceProvider::<TestRenderer>::new()
            .panel(panel_vi)
            .panel(panel_en)
            .panel(panel_wrapped),
    )
    .create()
}

async fn get(app: &Application, user: &User, path: &str) -> laravel::testing::TestResponse {
    app.get(path).header("accept", "application/json").acting_as(user).await
}

async fn post_json(app: &Application, user: &User, path: &str, body: &Value) -> laravel::testing::TestResponse {
    app.post(path)
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .json(body)
        .acting_as(user)
        .await
}

async fn patch_json(app: &Application, user: &User, path: &str, body: &Value) -> laravel::testing::TestResponse {
    app.patch(path)
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .json(body)
        .acting_as(user)
        .await
}

async fn seed_item(
    name: &str,
    status: &str,
    note: Option<&str>,
    on_sale: bool,
    sale_price: Option<i64>,
    owner: Option<&User>,
) -> V17Item {
    create!(V17Item {
        name: name.to_owned(),
        status: status.to_owned(),
        note: note.map(str::to_owned),
        on_sale: on_sale,
        sale_price: sale_price,
        promo_code: None,
        specs: None,
        raw_json: None,
        required_json: Some("{\"seed\":true}".to_owned()),
        locked_flag: false,
        owner_id: owner.map(|u| u.id),
        deleted_at: None,
    })
    .await
    .expect("seed v17 item")
}

// ---------------------------------------------------------------------------
// 1. TextColumn::limit
// ---------------------------------------------------------------------------

#[laravel::test(app = app)]
async fn text_column_limit_emits_schema_and_keeps_full_text_in_rows_widget_and_csv(app: Application) {
    let admin = user("admin").await;
    let long_note = "Ghi chú rất dài vượt xa giới hạn hai mươi ký tự để kiểm tra dữ liệu đầy đủ";
    seed_item("Bánh A", "paused", Some(long_note), false, None, None).await;

    let schema_res = get(&app, &admin, "/v17/_schema?page=v17-items").await;
    schema_res.assert_ok();
    let page: Value = schema_res.json();
    assert_schema("Page", &page);
    let note_col = page["table"]["columns"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["name"] == "note")
        .unwrap();
    assert_eq!(note_col["limit"], 20);

    // _rows returns full text.
    let rows_res = get(&app, &admin, "/v17/_rows/v17-items").await;
    rows_res.assert_ok();
    assert_eq!(rows_res.json()["data"][0]["note"], long_note);

    // TableWidget returns full text.
    let widget_res = get(&app, &admin, "/v17/_widgets/paused-items").await;
    widget_res.assert_ok();
    assert_eq!(widget_res.json()["data"][0]["note"], long_note);

    // CSV export returns full text.
    let csv_res = get(&app, &admin, "/v17/_export/v17-items").await;
    csv_res.assert_ok();
    let csv = csv_res.text();
    assert!(csv.contains(long_note), "CSV must contain full note text: {csv}");
}

// ---------------------------------------------------------------------------
// 2. Conditional field locking (disabled_when) — runtime enforcement
// ---------------------------------------------------------------------------

#[laravel::test(app = app)]
async fn disabled_when_ignores_locked_fields_on_create_and_update_and_checks_permissions_first(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;

    // Permission checked before validation: viewer gets 403, never 422.
    post_json(
        &app,
        &viewer,
        "/v17/_records/v17-items",
        &json!({
            "name": "",
            "on_sale": false,
            "sale_price": 1,
            "required_json": "{bad"
        }),
    )
    .await
    .assert_status(403);

    // CREATE with condition true (`on_sale == false`):
    // - `sale_price: 5` (invalid < 1000, no default) is ignored -> stored as NULL, no 422!
    // - `promo_code: "HACK"` (has default "DEFAULT-CODE") is ignored -> stored as "DEFAULT-CODE"!
    let create_res = post_json(
        &app,
        &admin,
        "/v17/_records/v17-items",
        &json!({
            "name": "Sản phẩm 1",
            "on_sale": false,
            "sale_price": 5,
            "promo_code": "HACK",
            "required_json": "{\"ok\":true}"
        }),
    )
    .await;
    create_res.assert_status(201);
    let created: Value = create_res.json();
    let key = created["key"].as_str().unwrap().to_owned();
    let stored = V17Item::query()
        .find(key.parse::<u64>().unwrap())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(stored.sale_price, None);
    assert_eq!(stored.promo_code.as_deref(), Some("DEFAULT-CODE"));

    // CREATE with condition false (`on_sale == true`): values are saved.
    let sale_res = post_json(
        &app,
        &admin,
        "/v17/_records/v17-items",
        &json!({
            "name": "Sản phẩm giảm giá",
            "on_sale": true,
            "sale_price": 250_000,
            "promo_code": "SUMMER",
            "required_json": "{\"ok\":true}"
        }),
    )
    .await;
    sale_res.assert_status(201);
    let sale_id: u64 = sale_res.json()["key"].as_str().unwrap().parse().unwrap();
    let stored_sale = V17Item::query().find(sale_id).await.unwrap().unwrap();
    assert_eq!(stored_sale.sale_price, Some(250_000));
    assert_eq!(stored_sale.promo_code.as_deref(), Some("SUMMER"));

    // UPDATE: viewer gets 403 before 422.
    patch_json(
        &app,
        &viewer,
        &format!("/v17/_records/v17-items/{sale_id}"),
        &json!({ "required_json": "{bad" }),
    )
    .await
    .assert_status(403);

    // UPDATE: turning `on_sale` off in the same request locks `sale_price` -> old value 250_000 kept,
    // submitted 999 (even invalid!) is ignored.
    patch_json(
        &app,
        &admin,
        &format!("/v17/_records/v17-items/{sale_id}"),
        &json!({
            "on_sale": false,
            "sale_price": 999,
            "promo_code": "OVERWRITTEN"
        }),
    )
    .await
    .assert_ok();
    let after_lock = V17Item::query().find(sale_id).await.unwrap().unwrap();
    assert!(!after_lock.on_sale);
    assert_eq!(after_lock.sale_price, Some(250_000));
    assert_eq!(after_lock.promo_code.as_deref(), Some("SUMMER"));

    // UPDATE while still `on_sale == false` (not sent in body): merged state uses stored `false`,
    // so submitted `sale_price` is still ignored.
    patch_json(
        &app,
        &admin,
        &format!("/v17/_records/v17-items/{sale_id}"),
        &json!({ "sale_price": 120_000 }),
    )
    .await
    .assert_ok();
    let still_locked = V17Item::query().find(sale_id).await.unwrap().unwrap();
    assert_eq!(still_locked.sale_price, Some(250_000));

    // UPDATE: turning `on_sale` back on in the SAME request unlocks `sale_price` -> saved!
    patch_json(
        &app,
        &admin,
        &format!("/v17/_records/v17-items/{sale_id}"),
        &json!({
            "on_sale": true,
            "sale_price": 180_000,
            "promo_code": "VIP"
        }),
    )
    .await
    .assert_ok();
    let unlocked = V17Item::query().find(sale_id).await.unwrap().unwrap();
    assert!(unlocked.on_sale);
    assert_eq!(unlocked.sale_price, Some(180_000));
    assert_eq!(unlocked.promo_code.as_deref(), Some("VIP"));

    // Target field `locked_flag` is statically `disabled` and stored as `false`.
    // Submitting `"locked_flag": true` in body must NOT enter merged state to lock `specs`.
    patch_json(
        &app,
        &admin,
        &format!("/v17/_records/v17-items/{sale_id}"),
        &json!({
            "locked_flag": true,
            "specs": "{\"kept\":true}"
        }),
    )
    .await
    .assert_ok();
    let with_specs = V17Item::query().find(sale_id).await.unwrap().unwrap();
    assert_eq!(with_specs.specs, Some(json!({"kept": true})));
    // The statically disabled field itself is not written either.
    assert!(!with_specs.locked_flag);

    // Nor on create: the value a client sends for a disabled field is dropped.
    let created = post_json(
        &app,
        &admin,
        "/v17/_records/v17-items",
        &json!({
            "name": "Bánh khoá cứng",
            "locked_flag": true,
            "required_json": "{}"
        }),
    )
    .await;
    created.assert_status(201);
    let created_id: i64 = created.json()["key"].as_str().unwrap().parse().unwrap();
    let created = V17Item::query().find(created_id).await.unwrap().unwrap();
    assert!(!created.locked_flag);
}

// ---------------------------------------------------------------------------
// 3. JsonInput & JsonEntry — save, read, syntax error, oversize, empty + required
// ---------------------------------------------------------------------------

#[laravel::test(app = app)]
async fn json_input_and_entry_round_trip_and_validate_across_dbs(app: Application) {
    let admin = user("admin").await;

    // Save messy JSON with extra whitespace -> stored parsed/compact, read back pretty-printed with 2 spaces.
    let create_res = post_json(
        &app,
        &admin,
        "/v17/_records/v17-items",
        &json!({
            "name": "Bánh JSON",
            "specs": "  { \n\t \"a\" : [ \"Dâu Đà Lạt\" , true ] , \"b\": 1 }  ",
            "raw_json": " {   \"k\" :   [ 1 , 2 ] } ",
            "required_json": " { \"req\" : 1 } "
        }),
    )
    .await;
    create_res.assert_status(201);
    let id: u64 = create_res.json()["key"].as_str().unwrap().parse().unwrap();

    // Verify stored text column stripped user whitespace.
    let db_row = V17Item::query().find(id).await.unwrap().unwrap();
    assert_eq!(db_row.raw_json.as_deref(), Some("{\"k\":[1,2]}"));
    assert_eq!(db_row.specs, Some(json!({"a": ["Dâu Đà Lạt", true], "b": 1})));

    // GET _records returns 2-space formatted JSON string.
    let rec_res = get(&app, &admin, &format!("/v17/_records/v17-items/{id}")).await;
    rec_res.assert_ok();
    let rec: Value = rec_res.json();
    assert_schema("Record", &rec);
    let expected_specs = "{\n  \"a\": [\n    \"Dâu Đà Lạt\",\n    true\n  ],\n  \"b\": 1\n}";
    assert_eq!(rec["data"]["specs"], expected_specs);
    assert_eq!(rec["data"]["raw_json"], "{\n  \"k\": [\n    1,\n    2\n  ]\n}");

    // GET _infolist returns 2-space formatted JSON string (and null stays null after clearing).
    let info_res = get(&app, &admin, &format!("/v17/_infolist/v17-items/{id}")).await;
    info_res.assert_ok();
    let info: Value = info_res.json();
    assert_schema("InfolistRecord", &info);
    assert_eq!(info["data"]["specs"], expected_specs);
    assert_eq!(info["data"]["raw_json"], "{\n  \"k\": [\n    1,\n    2\n  ]\n}");

    // Clearing nullable JSON with empty string stores NULL and reads back as null.
    patch_json(
        &app,
        &admin,
        &format!("/v17/_records/v17-items/{id}"),
        &json!({ "specs": "", "raw_json": "   " }),
    )
    .await
    .assert_ok();
    let cleared_rec = get(&app, &admin, &format!("/v17/_records/v17-items/{id}")).await;
    cleared_rec.assert_ok();
    assert_eq!(cleared_rec.json()["data"]["specs"], Value::Null);
    assert_eq!(cleared_rec.json()["data"]["raw_json"], Value::Null);
    let cleared_info = get(&app, &admin, &format!("/v17/_infolist/v17-items/{id}")).await;
    cleared_info.assert_ok();
    assert_eq!(cleared_info.json()["data"]["specs"], Value::Null);

    // Syntax error -> 422 on field key with line & column in Vietnamese (`Locale::Vi`).
    let bad_vi = post_json(
        &app,
        &admin,
        "/v17/_records/v17-items",
        &json!({
            "name": "Lỗi JSON",
            "specs": "{\n  \"a\": }",
            "required_json": "{}"
        }),
    )
    .await;
    bad_vi.assert_status(422);
    let bad_vi_body: Value = bad_vi.json();
    assert_schema("ValidationError", &bad_vi_body);
    let vi_msg = bad_vi_body["errors"]["specs"][0].as_str().unwrap();
    assert!(
        vi_msg.starts_with("Nội dung JSON không hợp lệ ở dòng 2, cột "),
        "unexpected vi syntax error: {vi_msg}"
    );

    // Syntax error in English (`Locale::En`).
    let bad_en = post_json(
        &app,
        &admin,
        "/v17-en/_records/v17-items",
        &json!({
            "name": "Bad JSON",
            "specs": "{\n  \"a\": }",
            "required_json": "{}"
        }),
    )
    .await;
    bad_en.assert_status(422);
    let en_msg = bad_en.json()["errors"]["specs"][0].as_str().unwrap().to_owned();
    assert!(
        en_msg.starts_with("Invalid JSON at line 2, column "),
        "unexpected en syntax error: {en_msg}"
    );

    // Oversize (> 65536 bytes) -> 422 on field key.
    let huge = format!("\"{}\"", "a".repeat(65_536)); // 65538 bytes
    let big_vi = post_json(
        &app,
        &admin,
        "/v17/_records/v17-items",
        &json!({
            "name": "Quá cỡ",
            "specs": huge,
            "required_json": "{}"
        }),
    )
    .await;
    big_vi.assert_status(422);
    assert_eq!(big_vi.json()["errors"]["specs"][0], "Nội dung JSON tối đa 65536 byte.");

    let big_en = post_json(
        &app,
        &admin,
        "/v17-en/_records/v17-items",
        &json!({
            "name": "Too big",
            "specs": huge,
            "required_json": "{}"
        }),
    )
    .await;
    big_en.assert_status(422);
    assert_eq!(
        big_en.json()["errors"]["specs"][0],
        "JSON content may be at most 65536 bytes."
    );

    // Empty string on required JSON field -> 422 on field key.
    let missing_req = post_json(
        &app,
        &admin,
        "/v17/_records/v17-items",
        &json!({
            "name": "Thiếu JSON",
            "required_json": ""
        }),
    )
    .await;
    missing_req.assert_status(422);
    assert!(missing_req.json()["errors"]["required_json"].is_array());

    // `laravel::db::Json<T>` column support (save + read back via _records and _infolist).
    let wrapped_res = post_json(
        &app,
        &admin,
        "/wrapped/_records/wrapped-json",
        &json!({
            "name": "Bọc Json<T>",
            "specs": "  { \"gram\" : 500 }  "
        }),
    )
    .await;
    wrapped_res.assert_status(201);
    let wrapped_key = wrapped_res.json()["key"].as_str().unwrap().to_owned();
    let wrapped_rec = get(&app, &admin, &format!("/wrapped/_records/wrapped-json/{wrapped_key}")).await;
    wrapped_rec.assert_ok();
    assert_eq!(wrapped_rec.json()["data"]["specs"], "{\n  \"gram\": 500\n}");
    let wrapped_info = get(&app, &admin, &format!("/wrapped/_infolist/wrapped-json/{wrapped_key}")).await;
    wrapped_info.assert_ok();
    assert_eq!(wrapped_info.json()["data"]["specs"], "{\n  \"gram\": 500\n}");
}

// ---------------------------------------------------------------------------
// 4. Filter defaults + empty filter[name]=
// ---------------------------------------------------------------------------

#[laravel::test(app = app)]
async fn filter_defaults_emit_in_schema_and_empty_filter_param_is_unfiltered(app: Application) {
    let admin = user("admin").await;
    seed_item("A", "active", None, true, None, None).await;
    seed_item("B", "paused", None, false, None, None).await;

    let page_res = get(&app, &admin, "/v17/_schema?page=v17-items").await;
    page_res.assert_ok();
    let page: Value = page_res.json();
    assert_schema("Page", &page);
    let filters = page["table"]["filters"].as_array().unwrap();
    assert_eq!(filters[0]["default"], "active");
    assert_eq!(filters[1]["default"], true);

    // Server does NOT auto-apply defaults when filter params are absent.
    let all_res = get(&app, &admin, "/v17/_rows/v17-items").await;
    all_res.assert_ok();
    assert_eq!(all_res.json()["total"], 2);

    // Empty `filter[status]=` and `filter[on_sale]=` mean unfiltered (200, not 422).
    let cleared_res = get(&app, &admin, "/v17/_rows/v17-items?filter[status]=&filter[on_sale]=").await;
    cleared_res.assert_ok();
    assert_eq!(cleared_res.json()["total"], 2);

    // CSV export shares filter reading: empty filter params return all rows (200, not 422).
    let csv_res = get(&app, &admin, "/v17/_export/v17-items?filter[status]=&filter[on_sale]=").await;
    csv_res.assert_ok();
    let csv = csv_res.text();
    assert!(
        csv.contains("A") && csv.contains("B"),
        "CSV should contain both rows: {csv}"
    );

    // Non-empty filter still filters properly.
    let filtered_res = get(
        &app,
        &admin,
        "/v17/_rows/v17-items?filter[status]=paused&filter[on_sale]=false",
    )
    .await;
    filtered_res.assert_ok();
    let filtered: Value = filtered_res.json();
    assert_eq!(filtered["total"], 1);
    assert_eq!(filtered["data"][0]["name"], "B");
}

// ---------------------------------------------------------------------------
// 5. TableWidget::query
// ---------------------------------------------------------------------------

#[laravel::test(app = app)]
async fn table_widget_query_narrows_after_resource_query_and_isolates_errors(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let other_staff = user("staff").await;

    seed_item("Active Staff", "active", None, false, None, Some(&staff)).await;
    seed_item("Paused Staff", "paused", None, false, None, Some(&staff)).await;
    seed_item("Archived Staff", "archived", None, false, None, Some(&staff)).await;
    seed_item("Paused Other", "paused", None, false, None, Some(&other_staff)).await;
    seed_item("Archived Other", "archived", None, false, None, Some(&other_staff)).await;
    let mut trashed = seed_item("Paused Trashed", "paused", None, false, None, Some(&staff)).await;
    update!(trashed {
        deleted_at: Some(Timestamp::now()),
    })
    .await
    .unwrap();
    let mut archived_trashed = seed_item("Archived Trashed", "archived", None, false, None, Some(&staff)).await;
    update!(archived_trashed {
        deleted_at: Some(Timestamp::now()),
    })
    .await
    .unwrap();

    // Staff sees ONLY their own non-trashed paused row (never active, never other_staff, never trashed).
    let staff_res = get(&app, &staff, "/v17/_widgets/paused-items").await;
    staff_res.assert_ok();
    let staff_data: Value = staff_res.json();
    let names: Vec<&str> = staff_data["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, vec!["Paused Staff"]);

    // OR condition (`|`) inside TableWidget::query stays scoped under R::query(user) and soft-delete live filter.
    let or_res = get(&app, &staff, "/v17/_widgets/or-items").await;
    or_res.assert_ok();
    let or_data: Value = or_res.json();
    let or_names: Vec<&str> = or_data["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["name"].as_str().unwrap())
        .collect();
    assert_eq!(or_names.len(), 2);
    assert!(or_names.contains(&"Paused Staff"));
    assert!(or_names.contains(&"Archived Staff"));
    for forbidden in [
        "Active Staff",
        "Paused Other",
        "Archived Other",
        "Paused Trashed",
        "Archived Trashed",
    ] {
        assert!(
            !or_names.contains(&forbidden),
            "or-items leaked {forbidden}: {or_names:?}"
        );
    }

    // Admin sees both non-trashed paused rows (still excludes active & trashed).
    let admin_res = get(&app, &admin, "/v17/_widgets/paused-items").await;
    admin_res.assert_ok();
    let admin_data: Value = admin_res.json();
    let admin_names: Vec<&str> = admin_data["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["name"].as_str().unwrap())
        .collect();
    assert_eq!(admin_names.len(), 2);
    assert!(admin_names.contains(&"Paused Staff"));
    assert!(admin_names.contains(&"Paused Other"));

    // Error inside widget query stays an isolated 500 with plain message; sibling widget still works.
    let broken = get(&app, &admin, "/v17/_widgets/broken-query").await;
    broken.assert_status(500);
    assert_eq!(broken.json(), json!({ "message": "The widget could not be loaded." }));
    assert!(!broken.text().contains("nonexistent_column_xyz"));
    get(&app, &admin, "/v17/_widgets/paused-items").await.assert_ok();
}

// ---------------------------------------------------------------------------
// 6. Resource::HIDDEN_IN_NAVIGATION
// ---------------------------------------------------------------------------

#[laravel::test(app = app)]
async fn hidden_in_navigation_omits_menu_group_and_badge_while_keeping_routes_and_auth(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;

    HIDDEN_BADGE_CALLS.store(0, Ordering::SeqCst);
    let page_res = get(&app, &admin, "/v17/_schema").await;
    page_res.assert_ok();
    let page: Value = page_res.json();
    assert_schema("Page", &page);

    // Hidden resource and its otherwise-empty group do not appear in navigation.
    let nav = page["navigation"].as_array().unwrap();
    for group in nav {
        assert_ne!(group["label"].as_str(), Some("Nhóm ẩn hoàn toàn"));
        for item in group["items"].as_array().unwrap() {
            assert_ne!(item["page"].as_str(), Some("hidden-cats"));
        }
    }
    // navigation_badge on the hidden resource was never called.
    assert_eq!(HIDDEN_BADGE_CALLS.load(Ordering::SeqCst), 0);

    // Direct access still works for authorized users (200) and still forbids unauthorized users (403).
    let list_res = get(&app, &admin, "/v17/_schema?page=hidden-cats").await;
    list_res.assert_ok();
    let list_page: Value = list_res.json();
    assert_schema("Page", &list_page);
    assert_eq!(list_page["page"]["resource"]["slug"], "hidden-cats");

    get(&app, &viewer, "/v17/_schema?page=hidden-cats")
        .await
        .assert_status(403);
}

// ---------------------------------------------------------------------------
// 7. Boot checks for all v1.7 errors
// ---------------------------------------------------------------------------

#[model]
pub struct CheckTag {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct CheckChild {
    pub id: u64,
    pub parent_id: u64,
    pub title: String,
    pub active: bool,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct CheckParent {
    pub id: u64,
    pub title: String,
    pub status: String,
    pub tier: String,
    pub active: bool,
    pub price: i64,
    pub weight: f64,
    pub cover: Option<String>,
    pub tags_col: DbJson<Vec<String>>,
    pub specs: Option<Value>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many]
    pub check_tags: BelongsToMany<CheckTag>,
}

struct BootUser;

#[laravel::input]
#[validate(authenticated)]
pub struct DummyIn {
    pub title: String,
}

macro_rules! boot_resource {
    ($name:ident, $model:ty, $slug:literal, $table:expr, $form:expr, $rels:expr) => {
        struct $name;
        impl Resource for $name {
            type Model = $model;
            type User = BootUser;
            type CreateInput = DummyIn;
            type UpdateInput = DummyIn;
            const SLUG: &'static str = $slug;
            const ICON: Icon = Icon::Cube;
            fn label() -> &'static str {
                $slug
            }
            fn plural_label() -> &'static str {
                $slug
            }
            fn table(table: Table<$model>) -> Table<$model> {
                ($table)(table)
            }
            fn form(form: Form<$model>) -> Form<$model> {
                ($form)(form)
            }
            fn query(_: &BootUser) -> Builder<$model> {
                <$model>::query()
            }
            fn can_view_any(_: &BootUser) -> bool {
                true
            }
            fn can_view(_: &BootUser, _: &$model) -> bool {
                true
            }
            fn can_create(_: &BootUser) -> bool {
                true
            }
            fn can_update(_: &BootUser, _: &$model) -> bool {
                true
            }
            fn can_delete(_: &BootUser, _: &$model) -> bool {
                true
            }
            async fn create(_: DummyIn) -> laravel::Result<$model> {
                Err(laravel::abort_with(501, "unused"))
            }
            async fn update(_: $model, _: DummyIn) -> laravel::Result<$model> {
                Err(laravel::abort_with(501, "unused"))
            }
            async fn delete(_: $model) -> laravel::Result<()> {
                Err(laravel::abort_with(501, "unused"))
            }
            fn relations() -> Vec<RelationManager<$model, BootUser>> {
                ($rels)()
            }
        }
    };
}

boot_resource!(
    CheckTagResource,
    CheckTag,
    "tags",
    |t: Table<CheckTag>| t.column(TextColumn::make(CheckTag::name)),
    |f: Form<CheckTag>| f.field(TextInput::make(CheckTag::name)),
    Vec::new
);

boot_resource!(
    CheckChildResource,
    CheckChild,
    "children",
    |t: Table<CheckChild>| t.column(TextColumn::make(CheckChild::title)),
    |f: Form<CheckChild>| f.field(TextInput::make(CheckChild::title)),
    Vec::new
);

fn check_panel<R: Resource<User = BootUser>>() -> Result<(), tinoleaf::PanelError> {
    Panel::<BootUser>::make("check")
        .access(|_| true)
        .resource::<CheckTagResource>()
        .resource::<CheckChildResource>()
        .resource::<R>()
        .check()
}

fn assert_boot_err(res: Result<(), tinoleaf::PanelError>, needle: &str) {
    let err = res.expect_err(&format!("expected boot error containing `{needle}`"));
    let msg = err.to_string();
    assert!(
        msg.contains(needle),
        "expected boot error containing `{needle}`, got: {msg}"
    );
}

#[test]
fn boot_rejects_invalid_text_column_limit() {
    boot_resource!(
        LimitZero,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title).limit(0)),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::title)),
        Vec::new
    );
    boot_resource!(
        LimitOver,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title).limit(501)),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::title)),
        Vec::new
    );
    assert_boot_err(check_panel::<LimitZero>(), "1 and 500");
    assert_boot_err(check_panel::<LimitOver>(), "1 and 500");

    // Widget table column limit is also checked.
    boot_resource!(
        ValidParent,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title).limit(500)),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::title)),
        Vec::new
    );
    let widget_err = Panel::<BootUser>::make("check")
        .access(|_| true)
        .resource::<ValidParent>()
        .widget(TableWidget::<ValidParent>::latest("w", 5).column(TextColumn::make(CheckParent::title).limit(0)))
        .check();
    assert_boot_err(widget_err, "1 and 500");
}

#[test]
fn text_columns_take_two_to_four_lines() {
    let check = |lines| {
        Panel::<BootUser>::make("check")
            .access(|_| true)
            .resource::<LinesParent>()
            .widget(
                TableWidget::<LinesParent>::latest("w", 5).column(TextColumn::make(CheckParent::title).lines(lines)),
            )
            .check()
    };
    boot_resource!(
        LinesParent,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title).lines(2)),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::title)),
        Vec::new
    );
    boot_resource!(
        LinesOver,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title).lines(5)),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::title)),
        Vec::new
    );
    for lines in 2..=4 {
        assert!(check(lines).is_ok());
    }
    assert_boot_err(check(1), "lines(1) must be between 2 and 4");
    assert_boot_err(check_panel::<LinesOver>(), "lines(5) must be between 2 and 4");
}

#[test]
fn text_columns_take_a_minimum_width_of_80_to_600_pixels() {
    let check = |pixels| {
        Panel::<BootUser>::make("check")
            .access(|_| true)
            .resource::<WidthParent>()
            .widget(
                TableWidget::<WidthParent>::latest("w", 5)
                    .column(TextColumn::make(CheckParent::title).min_width(pixels)),
            )
            .check()
    };
    boot_resource!(
        WidthParent,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title).min_width(280)),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::title)),
        Vec::new
    );
    for pixels in [80, 600] {
        assert!(check(pixels).is_ok());
    }
    assert_boot_err(check(79), "min_width(79) must be between 80 and 600");
    assert_boot_err(check(601), "min_width(601) must be between 80 and 600");
}

#[test]
fn boot_rejects_invalid_select_filter_default() {
    boot_resource!(
        BadFilterDefault,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)).filter(
            SelectFilter::make(CheckParent::status)
                .options([("active", "Active"), ("paused", "Paused")])
                .default("unknown")
        ),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::title)),
        Vec::new
    );
    assert_boot_err(check_panel::<BadFilterDefault>(), "static options");
}

#[test]
fn boot_rejects_invalid_json_input_rows_and_default() {
    boot_resource!(
        RowsLow,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f.field(JsonInput::make(CheckParent::specs).rows(3)),
        Vec::new
    );
    boot_resource!(
        RowsHigh,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f.field(JsonInput::make(CheckParent::specs).rows(31)),
        Vec::new
    );
    boot_resource!(
        BadDefaultJson,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f.field(JsonInput::make(CheckParent::specs).default("{not-json")),
        Vec::new
    );
    assert_boot_err(check_panel::<RowsLow>(), "4 and 30");
    assert_boot_err(check_panel::<RowsHigh>(), "4 and 30");
    assert_boot_err(check_panel::<BadDefaultJson>(), "not valid JSON");
}

#[test]
fn boot_rejects_every_invalid_disabled_when_configuration() {
    // 1. Target not in form.
    boot_resource!(
        MissingTarget,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(TextInput::make(CheckParent::title).disabled_when(When::eq(CheckParent::active, false))),
        Vec::new
    );
    assert_boot_err(check_panel::<MissingTarget>(), "not a field in this form");

    // 2. Self-reference.
    boot_resource!(
        SelfRef,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(TextInput::make(CheckParent::title).disabled_when(When::blank(CheckParent::title))),
        Vec::new
    );
    assert_boot_err(check_panel::<SelfRef>(), "cannot target itself");

    // 3. Chaining.
    boot_resource!(
        Chained,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(Toggle::make(CheckParent::active))
            .field(TextInput::make(CheckParent::status).disabled_when(When::eq(CheckParent::active, false)))
            .field(TextInput::make(CheckParent::title).disabled_when(When::blank(CheckParent::status))),
        Vec::new
    );
    assert_boot_err(check_panel::<Chained>(), "chaining is not supported");

    // 4. eq on multi-value field (tags) and on json field.
    boot_resource!(
        EqOnMulti,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(TagsInput::make(CheckParent::tags_col))
            .field(TextInput::make(CheckParent::title).disabled_when(When::eq(CheckParent::tags_col, "a"))),
        Vec::new
    );
    assert_boot_err(check_panel::<EqOnMulti>(), "single-value field");

    boot_resource!(
        EqOnJson,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(JsonInput::make(CheckParent::specs))
            .field(TextInput::make(CheckParent::title).disabled_when(When::eq(CheckParent::specs, "{}"))),
        Vec::new
    );
    assert_boot_err(check_panel::<EqOnJson>(), "single-value field");

    // 5. Type mismatch (string on toggle; string on money).
    boot_resource!(
        WrongTypeToggle,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(Toggle::make(CheckParent::active))
            .field(TextInput::make(CheckParent::title).disabled_when(When::eq(CheckParent::active, "false"))),
        Vec::new
    );
    assert_boot_err(check_panel::<WrongTypeToggle>(), "pass a boolean");

    boot_resource!(
        WrongTypeNumber,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(MoneyInput::make(CheckParent::price))
            .field(TextInput::make(CheckParent::title).disabled_when(When::eq(CheckParent::price, "100"))),
        Vec::new
    );
    assert_boot_err(check_panel::<WrongTypeNumber>(), "pass a number");

    // 6. Value not in static select / radio options.
    boot_resource!(
        NotInSelectOptions,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(Select::make(CheckParent::status).options([("active", "Active")]))
            .field(TextInput::make(CheckParent::title).disabled_when(When::eq(CheckParent::status, "ghost"))),
        Vec::new
    );
    assert_boot_err(check_panel::<NotInSelectOptions>(), "static options");

    boot_resource!(
        NotInRadioOptions,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(Radio::make(CheckParent::tier).option("vip", "VIP"))
            .field(TextInput::make(CheckParent::title).disabled_when(When::is_in(CheckParent::tier, ["vip", "gold"]))),
        Vec::new
    );
    assert_boot_err(check_panel::<NotInRadioOptions>(), "static options");

    // 7. Empty or > 50 values in `is_in`.
    boot_resource!(
        EmptyIn,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::status)).field(
            TextInput::make(CheckParent::title).disabled_when(When::is_in(CheckParent::status, Vec::<&str>::new()))
        ),
        Vec::new
    );
    assert_boot_err(check_panel::<EmptyIn>(), "1 to 50 values");

    // 8. Non-finite float.
    boot_resource!(
        NonFinite,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f
            .field(NumberInput::make(CheckParent::weight))
            .field(TextInput::make(CheckParent::title).disabled_when(When::eq(CheckParent::weight, f64::NAN))),
        Vec::new
    );
    assert_boot_err(check_panel::<NonFinite>(), "non-finite");

    // 9. disabled_when on FileUpload.
    boot_resource!(
        OnFileUpload,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f.field(Toggle::make(CheckParent::active)).field(
            FileUpload::make(CheckParent::cover)
                .image()
                .disabled_when(When::eq(CheckParent::active, false))
        ),
        Vec::new
    );
    assert_boot_err(check_panel::<OnFileUpload>(), "FileUpload");

    // 10. disabled_when on MultiSelect::belongs_to_many.
    boot_resource!(
        OnBelongsToMany,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f.field(Toggle::make(CheckParent::active)).field(
            MultiSelect::belongs_to_many("tag_ids", CheckParent::check_tags, CheckTag::name)
                .disabled_when(When::eq(CheckParent::active, false))
        ),
        Vec::new
    );
    assert_boot_err(check_panel::<OnBelongsToMany>(), "belongs_to_many");

    // 11. disabled_when in action dialog is allowed since schema v1.8 / Tinoleaf 0.2.2.
    boot_resource!(
        InActionDialog,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)).action(
            Action::<CheckParent, BootUser>::make("do-it", "Do it")
                .field(Toggle::make(CheckParent::active))
                .field(TextInput::make(CheckParent::title).disabled_when(When::eq(CheckParent::active, false)))
                .can_run(|_, _| true)
                .handle(|_, _| async { Ok(ActionOutcome::success("ok")) })
        ),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::title)),
        Vec::new
    );
    check_panel::<InActionDialog>().expect("disabled_when in action dialogs is allowed");

    // 12. disabled_when in relation manager form is allowed since schema v1.8 / Tinoleaf 0.2.2.
    boot_resource!(
        InRelationForm,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f.field(TextInput::make(CheckParent::title)),
        || vec![
            RelationManager::has_many::<CheckChildResource>("children", CheckChild::parent_id)
                .title("Children")
                .table(|t| t.column(TextColumn::make(CheckChild::title)))
                .form(|f| {
                    f.field(Toggle::make(CheckChild::active))
                        .field(TextInput::make(CheckChild::title).disabled_when(When::eq(CheckChild::active, false)))
                })
                .into()
        ]
    );
    check_panel::<InRelationForm>().expect("disabled_when in relation manager forms is allowed");

    // 13. Valid cross-tab / blank on multi-value passes boot!
    boot_resource!(
        ValidCrossTab,
        CheckParent,
        "p",
        |t: Table<CheckParent>| t.column(TextColumn::make(CheckParent::title)),
        |f: Form<CheckParent>| f.tabs(
            Tabs::new()
                .tab(Tab::make("a", "A").section(Section::make("S1").field(TagsInput::make(CheckParent::tags_col))))
                .tab(
                    Tab::make("b", "B").section(
                        Section::make("S2").field(
                            TextInput::make(CheckParent::title).disabled_when(When::blank(CheckParent::tags_col))
                        )
                    )
                )
        ),
        Vec::new
    );
    check_panel::<ValidCrossTab>().expect("cross-tab blank condition on tags should boot");
}
