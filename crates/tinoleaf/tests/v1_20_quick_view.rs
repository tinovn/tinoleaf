//! Phase 15 (`Table::quick_view()`, schema `1.20`): right-side quick-view drawer backend contract.
//!
//! Covers:
//! 1. Backwards compatibility (`0.3.2`): without `.quick_view()`, `_schema`, `_rows`, and `_infolist`
//!    emit zero new fields (`quick_view`, `infolist` on list, `title`, `actions`, `can.view`).
//! 2. Boot check (`Panel::check`): enabling `Table::quick_view()` without declaring `infolist()` fails.
//! 3. Embedded tables (`RelationManager` and `CustomPage` `PageTable`): `quick_view` is stripped and
//!    `_can.view` is not turned on from `quick_view` alone.
//! 4. Top-level list `_schema` + `_rows` with `quick_view()` (even without `ViewAction`):
//!    `table.quick_view === true`, `page.infolist` included on list page, `row._can.view` computed per
//!    record via `R::can_view(user, &record)`, and masked columns remain masked in `_rows` with zero
//!    raw PII leaked into `_rows`.
//! 5. `_infolist/{resource}/{key}` permissions, projection, and leak prevention:
//!    - `401` unauthenticated, `403` no panel access, `404` out of `R::query(user)`, `403` `!can_view`.
//!    - `title` and `actions` are only computed after `can_view` passes; unauthorized actions omitted;
//!      link action URLs validated via safe relative URL rule.
//!    - Fields omitted/hidden from `infolist` (including when they are the table's first column or masked
//!      on the table) never leak anywhere in the `_infolist` response, including `title`.
//!    - Soft-deleted records open in `_infolist` with `can.trashed: true`, `can.delete: false`, and
//!      custom `actions` omitted.
//!    - Running a custom action with `expected_version` from `_infolist` updates the record and rejects
//!      stale versions with `409` (and unauthorized users with `403`).

mod common;

use common::{Category, EditProduct, NameInput, NewProduct, Product, User, assert_schema, can_use_panel, user};
use laravel::db::Builder;
use laravel::model::{Column, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};
use std::sync::atomic::{AtomicUsize, Ordering};
use tinoleaf::prelude::*;

static ACTION_CAN_RUN_CALLS: AtomicUsize = AtomicUsize::new(0);

#[model]
pub struct Cake {
    pub id: u64,
    pub name: String,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Slice {
    pub id: u64,
    pub cake_id: u64,
    pub label: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

fn may_manage(user: &User) -> bool {
    user.role == "admin"
}

/// Resource with `quick_view()` enabled and NO `ViewAction`, masked `sku` (acting as phone) on table,
/// exposed in `infolist`, plus `CONFLICT_CHECK = true`, scoped `query(user)` for `staff`,
/// `can_view` gating hidden rows for `viewer`, and header actions (one runnable, one link, one unsafe link).
struct QuickProductResource;

impl Resource for QuickProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;

    const SLUG: &'static str = "quick-products";
    const ICON: Icon = Icon::Cube;
    const CONFLICT_CHECK: bool = true;

    fn label() -> &'static str {
        "sản phẩm"
    }

    fn plural_label() -> &'static str {
        "Sản phẩm"
    }

    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(TextColumn::make(Product::name).label("Sản phẩm").sortable())
            // Masked on `_rows` (phone-like PII), exposed in `infolist` for authorized viewers.
            .column(
                TextColumn::make(Product::sku)
                    .label("Điện thoại")
                    .mono()
                    .mask_vn_phone(),
            )
            .column(MoneyColumn::make(Product::price).label("Giá"))
            .quick_view()
            .action(EditAction)
            .action(DeleteAction)
    }

    fn form(form: Form<Product>) -> Form<Product> {
        form.field(TextInput::make(Product::name).label("Tên").required())
            .field(TextInput::make(Product::sku).label("Điện thoại").required())
            .field(
                Select::make(Product::category_id)
                    .relationship(Category::name)
                    .required(),
            )
            .field(MoneyInput::make(Product::price).label("Giá").required())
            .field(Toggle::make(Product::visible).label("Hiện"))
    }

    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        infolist.columns(2).section(
            InfolistSection::make("Thông tin")
                .entry(TextEntry::make(Product::name).label("Tên"))
                // Full phone shown in infolist; `owner_id` / `visible` are intentionally omitted.
                .entry(TextEntry::make(Product::sku).label("Điện thoại").mono().copyable())
                .entry(MoneyEntry::make(Product::price).label("Giá")),
        )
    }

    fn header_actions() -> Vec<ResourceAction<Product, User>> {
        vec![
            Action::make("promote", "Nâng hạng Thân thiết")
                .icon(Icon::Crown)
                .color(Color::Success)
                .can_run(|user: &User, _record: &Product| {
                    ACTION_CAN_RUN_CALLS.fetch_add(1, Ordering::SeqCst);
                    may_manage(user)
                })
                .handle(|_ctx, mut product: Product| async move {
                    let next = product.price + 50_000;
                    update!(product { price: next }).await?;
                    Ok(ActionOutcome::success("Đã nâng hạng."))
                })
                .into(),
            Action::make("open-orders", "Xem đơn hàng")
                .icon(Icon::Clipboard)
                .can_run(|user: &User, _record: &Product| matches!(user.role.as_str(), "admin" | "viewer"))
                .url(|record: &Product| Some(format!("/admin/orders?q={}", record.id)))
                .into(),
            Action::make("bad-link", "Link lỗi")
                .can_run(|user: &User, _record: &Product| may_manage(user))
                .url(|_record: &Product| Some("https://evil.example/steal".to_owned()))
                .into(),
        ]
    }

    fn query(user: &User) -> Builder<Product> {
        match user.role.as_str() {
            "staff" => Product::query().filter(Product::owner_id.eq(user.id)),
            _ => Product::query(),
        }
    }

    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "viewer" | "staff" | "list_only")
    }

    fn can_view(user: &User, record: &Product) -> bool {
        match user.role.as_str() {
            "admin" | "staff" => true,
            "viewer" => record.visible,
            // `list_only` can list the table (`can_view_any = true`) but cannot view any record.
            _ => false,
        }
    }

    fn can_create(user: &User) -> bool {
        may_manage(user)
    }

    fn can_update(user: &User, _record: &Product) -> bool {
        may_manage(user)
    }

    fn can_delete(user: &User, _record: &Product) -> bool {
        may_manage(user)
    }

    async fn create(input: NewProduct) -> laravel::Result<Product> {
        create!(Product { ..input }).await
    }

    async fn update(mut record: Product, input: EditProduct) -> laravel::Result<Product> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: Product) -> laravel::Result<()> {
        record.delete().await
    }
}

/// Resource whose table's FIRST column is a masked/hidden field (`sku`, masked via `mask_vn_id`)
/// that is NOT declared in `infolist()`. Neither `data` nor `title` may leak the hidden field!
struct MaskedFirstColResource;

impl Resource for MaskedFirstColResource {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;

    const SLUG: &'static str = "secret-items";
    const ICON: Icon = Icon::Shield;

    fn label() -> &'static str {
        "hồ sơ"
    }

    fn plural_label() -> &'static str {
        "Hồ sơ"
    }

    fn table(table: Table<Product>) -> Table<Product> {
        table
            // First text column is masked AND intentionally omitted from `infolist()`.
            .column(TextColumn::make(Product::sku).label("Số căn cước").mask_vn_id())
            .column(TextColumn::make(Product::name).label("Tên"))
            .quick_view()
    }

    fn form(form: Form<Product>) -> Form<Product> {
        form.field(TextInput::make(Product::name).label("Tên").required())
    }

    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        infolist.entry(TextEntry::make(Product::name).label("Tên"))
    }

    fn query(_user: &User) -> Builder<Product> {
        Product::query()
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(user: &User, _record: &Product) -> bool {
        can_use_panel(user)
    }

    fn can_create(_user: &User) -> bool {
        false
    }

    fn can_update(_user: &User, _record: &Product) -> bool {
        false
    }

    fn can_delete(_user: &User, _record: &Product) -> bool {
        false
    }

    async fn create(input: NewProduct) -> laravel::Result<Product> {
        create!(Product { ..input }).await
    }

    async fn update(record: Product, _input: EditProduct) -> laravel::Result<Product> {
        Ok(record)
    }

    async fn delete(record: Product) -> laravel::Result<()> {
        record.delete().await
    }
}

/// Plain 0.3.2 resource WITHOUT `quick_view()` — must emit zero v1.20 quick-view fields.
struct PlainCategoryResource;

impl Resource for PlainCategoryResource {
    type Model = Category;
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

    fn table(table: Table<Category>) -> Table<Category> {
        table.column(TextColumn::make(Category::name).label("Tên"))
    }

    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name).label("Tên").required())
    }

    fn infolist(infolist: Infolist<Category>) -> Infolist<Category> {
        infolist.entry(TextEntry::make(Category::name).label("Tên"))
    }

    fn header_actions() -> Vec<ResourceAction<Category, User>> {
        vec![
            Action::make("noop", "Không làm gì")
                .can_run(|user: &User, _cat: &Category| may_manage(user))
                .handle(|_ctx, _cat: Category| async move { Ok(ActionOutcome::success("Xong.")) })
                .into(),
        ]
    }

    fn query(_user: &User) -> Builder<Category> {
        Category::query()
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(user: &User, _record: &Category) -> bool {
        can_use_panel(user)
    }

    fn can_create(user: &User) -> bool {
        may_manage(user)
    }

    fn can_update(user: &User, _record: &Category) -> bool {
        may_manage(user)
    }

    fn can_delete(user: &User, _record: &Category) -> bool {
        may_manage(user)
    }

    async fn create(input: NameInput) -> laravel::Result<Category> {
        create!(Category { name: input.name }).await
    }

    async fn update(record: Category, _input: NameInput) -> laravel::Result<Category> {
        Ok(record)
    }

    async fn delete(record: Category) -> laravel::Result<()> {
        record.delete().await
    }
}

/// Soft-delete resource with `quick_view()`, header action, and a child relation manager whose child
/// resource also enables `quick_view()`.
struct QuickCakeResource;

impl Resource for QuickCakeResource {
    type Model = Cake;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;

    const SLUG: &'static str = "cakes";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "bánh"
    }

    fn plural_label() -> &'static str {
        "Bánh"
    }

    fn soft_delete_column() -> Option<Column<Cake, Option<Timestamp>>> {
        Some(Cake::deleted_at)
    }

    fn table(table: Table<Cake>) -> Table<Cake> {
        table
            .column(TextColumn::make(Cake::name).label("Bánh"))
            .quick_view()
            .action(DeleteAction)
            .action(RestoreAction)
            .action(ForceDeleteAction)
    }

    fn form(form: Form<Cake>) -> Form<Cake> {
        form.field(TextInput::make(Cake::name).label("Tên").required())
    }

    fn infolist(infolist: Infolist<Cake>) -> Infolist<Cake> {
        infolist.entry(TextEntry::make(Cake::name).label("Tên"))
    }

    fn header_actions() -> Vec<ResourceAction<Cake, User>> {
        vec![
            Action::make("bake", "Nướng ngay")
                .can_run(|user: &User, _cake: &Cake| may_manage(user))
                .handle(|_ctx, _cake: Cake| async move { Ok(ActionOutcome::success("Đã nướng.")) })
                .into(),
        ]
    }

    fn relations() -> Vec<RelationManager<Cake, User>> {
        vec![
            RelationManager::has_many::<QuickSliceResource>("slices", Slice::cake_id)
                .title("Miếng bánh")
                .into(),
        ]
    }

    fn query(user: &User) -> Builder<Cake> {
        match user.role.as_str() {
            "staff" => Cake::query().filter(Cake::owner_id.eq(user.id)),
            _ => Cake::query(),
        }
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(user: &User, _record: &Cake) -> bool {
        can_use_panel(user)
    }

    fn can_create(user: &User) -> bool {
        may_manage(user)
    }

    fn can_update(user: &User, _record: &Cake) -> bool {
        may_manage(user)
    }

    fn can_delete(user: &User, _record: &Cake) -> bool {
        may_manage(user)
    }

    fn can_restore(user: &User, _record: &Cake) -> bool {
        may_manage(user)
    }

    fn can_force_delete(user: &User, _record: &Cake) -> bool {
        may_manage(user)
    }

    async fn create(input: NameInput) -> laravel::Result<Cake> {
        create!(Cake { name: input.name }).await
    }

    async fn update(record: Cake, _input: NameInput) -> laravel::Result<Cake> {
        Ok(record)
    }

    async fn delete(record: Cake) -> laravel::Result<()> {
        record.delete().await
    }
}

struct QuickSliceResource;

impl Resource for QuickSliceResource {
    type Model = Slice;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;

    const SLUG: &'static str = "slices";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "miếng"
    }

    fn plural_label() -> &'static str {
        "Miếng"
    }

    fn table(table: Table<Slice>) -> Table<Slice> {
        table.column(TextColumn::make(Slice::label).label("Miếng")).quick_view()
    }

    fn form(form: Form<Slice>) -> Form<Slice> {
        form.field(TextInput::make(Slice::label).label("Miếng").required())
    }

    fn infolist(infolist: Infolist<Slice>) -> Infolist<Slice> {
        infolist.entry(TextEntry::make(Slice::label).label("Miếng"))
    }

    fn query(_user: &User) -> Builder<Slice> {
        Slice::query()
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(user: &User, _record: &Slice) -> bool {
        can_use_panel(user)
    }

    fn can_create(_user: &User) -> bool {
        false
    }

    fn can_update(_user: &User, _record: &Slice) -> bool {
        false
    }

    fn can_delete(_user: &User, _record: &Slice) -> bool {
        false
    }

    async fn create(_input: NameInput) -> laravel::Result<Slice> {
        Err(laravel::abort_with(500, "unused"))
    }

    async fn update(record: Slice, _input: NameInput) -> laravel::Result<Slice> {
        Ok(record)
    }

    async fn delete(record: Slice) -> laravel::Result<()> {
        record.delete().await
    }
}

/// Resource enabling `quick_view()` WITHOUT `infolist()` — must fail `Panel::check()`.
struct MissingInfolistResource;

impl Resource for MissingInfolistResource {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;

    const SLUG: &'static str = "broken-quick";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "lỗi"
    }

    fn plural_label() -> &'static str {
        "Lỗi"
    }

    fn table(table: Table<Category>) -> Table<Category> {
        table.column(TextColumn::make(Category::name).label("Tên")).quick_view()
    }

    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name).label("Tên").required())
    }

    fn query(_user: &User) -> Builder<Category> {
        Category::query()
    }

    fn can_view_any(_user: &User) -> bool {
        true
    }

    fn can_view(_user: &User, _record: &Category) -> bool {
        true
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
        create!(Category { name: input.name }).await
    }

    async fn update(record: Category, _input: NameInput) -> laravel::Result<Category> {
        Ok(record)
    }

    async fn delete(record: Category) -> laravel::Result<()> {
        record.delete().await
    }
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new()
        .panel(|| {
            Panel::make("admin")
                .path("/admin")
                .brand("Shop")
                .access(|user: &User| {
                    !user.is_locked && matches!(user.role.as_str(), "admin" | "viewer" | "staff" | "list_only")
                })
                .resource::<PlainCategoryResource>()
                .resource::<QuickProductResource>()
                .resource::<QuickCakeResource>()
                .resource::<QuickSliceResource>()
                .custom_page(
                    CustomPage::<User>::make("ops", "Vận hành")
                        .can_access(can_use_panel)
                        .table(
                            PageTable::<QuickProductResource>::make("embedded-products", "Sản phẩm nhúng")
                                .table(|t| t.column(TextColumn::make(Product::name).label("Tên")).quick_view()),
                        ),
                )
        })
        .panel(|| {
            Panel::make("secret")
                .path("/secret")
                .brand("Secret")
                .access(can_use_panel)
                .resource::<MaskedFirstColResource>()
        });
    common::configure_with(provider).create()
}

async fn get(app: &Application, u: Option<&User>, path: &str) -> laravel::testing::TestResponse {
    let req = app.get(path).header("accept", "application/json");
    match u {
        Some(user) => req.acting_as(user).await,
        None => req.await,
    }
}

#[test]
fn panel_check_rejects_quick_view_without_infolist() {
    let panel = Panel::make("admin")
        .path("/admin")
        .brand("Shop")
        .access(can_use_panel)
        .resource::<MissingInfolistResource>();
    let err = panel
        .check()
        .expect_err("quick_view without infolist must fail boot check");
    assert!(
        err.to_string()
            .contains("Resource `broken-quick` enables Table::quick_view() but declares no infolist()"),
        "unexpected error: {err}"
    );
}

#[laravel::test(app = app)]
async fn backwards_compat_without_quick_view_emits_no_v1_20_quick_view_fields(app: Application) {
    let admin = user("admin").await;
    let cat = common::category("Bánh ngọt").await;

    // List schema omits `table.quick_view` and `page.infolist`.
    let schema = get(&app, Some(&admin), "/admin/_schema?page=plain-categories").await;
    schema.assert_ok();
    let schema_body = schema.json();
    assert_schema("Page", &schema_body);
    assert!(schema_body["table"].get("quick_view").is_none());
    assert!(schema_body.get("infolist").is_none());

    // Rows omit `_can.view` when neither `ViewAction` nor `quick_view` is enabled.
    let rows = get(&app, Some(&admin), "/admin/_rows/plain-categories").await;
    rows.assert_ok();
    let rows_body = rows.json();
    assert!(rows_body["data"][0]["_can"].get("view").is_none());

    // `_infolist` omits `title`, `actions`, `can.view`, and `can.actions`.
    let info = get(
        &app,
        Some(&admin),
        &format!("/admin/_infolist/plain-categories/{}", cat.id),
    )
    .await;
    info.assert_ok();
    let info_body = info.json();
    assert_schema("InfolistRecord", &info_body);
    assert!(info_body.get("title").is_none());
    assert!(info_body.get("actions").is_none());
    assert!(info_body["can"].get("view").is_none());
    assert!(info_body["can"].get("actions").is_none());
}

#[laravel::test(app = app)]
async fn quick_view_schema_rows_masking_and_permissions(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let staff = user("staff").await;
    let list_only = user("list_only").await;
    let customer = user("customer").await;
    let cat = common::category("Bánh kem").await;

    let visible_rec = common::product("Lan Nguyễn", "0901234567", &cat, Some(&admin), true).await;
    let hidden_rec = common::product("Trần Ẩn", "0919876543", &cat, Some(&admin), false).await;
    let staff_rec = common::product("Khách Của Staff", "0981112222", &cat, Some(&staff), true).await;

    // 1. List schema includes `table.quick_view: true` and `infolist`.
    let schema = get(&app, Some(&admin), "/admin/_schema?page=quick-products").await;
    schema.assert_ok();
    let schema_body = schema.json();
    assert_schema("Page", &schema_body);
    assert_eq!(schema_body["table"]["quick_view"], json!(true));
    assert!(
        schema_body["infolist"]["sections"]
            .as_array()
            .is_some_and(|s| !s.is_empty()),
        "list schema with quick_view must embed infolist: {schema_body}"
    );

    // 2. `_rows` computes `_can.view` per record even without `ViewAction`, AND masks PII with zero raw leak.
    let viewer_rows = get(&app, Some(&viewer), "/admin/_rows/quick-products").await;
    viewer_rows.assert_ok();
    let viewer_rows_text = viewer_rows.text();
    assert!(!viewer_rows_text.contains("0901234567"), "raw phone leaked into _rows");
    assert!(!viewer_rows_text.contains("0919876543"), "raw phone leaked into _rows");
    let viewer_rows_json = viewer_rows.json();
    let by_key = |rows: &Value, id: u64| -> Value {
        rows["data"]
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["_key"] == json!(id.to_string()))
            .cloned()
            .expect("row by key")
    };
    let vis_row = by_key(&viewer_rows_json, visible_rec.id);
    let hid_row = by_key(&viewer_rows_json, hidden_rec.id);
    assert_eq!(vis_row["sku"], json!("090***4567"));
    assert_eq!(vis_row["_can"]["view"], json!(true));
    assert!(hid_row["_can"].get("view").is_none());

    // `list_only` can list the resource, but `_can.view` is false (omitted) on every row.
    let lo_rows = get(&app, Some(&list_only), "/admin/_rows/quick-products").await;
    lo_rows.assert_ok();
    for row in lo_rows.json()["data"].as_array().unwrap() {
        assert!(row["_can"].get("view").is_none(), "list_only must not get _can.view");
    }

    // 3. `_infolist` enforces 401 -> 403 panel -> 404 out of scope -> 403 !can_view.
    let path = |id: u64| format!("/admin/_infolist/quick-products/{id}");
    get(&app, None, &path(visible_rec.id)).await.assert_status(401);
    get(&app, Some(&customer), &path(visible_rec.id))
        .await
        .assert_status(403);
    // Out of `staff`'s `query(user)` -> 404.
    get(&app, Some(&staff), &path(visible_rec.id)).await.assert_status(404);
    // In `query(user)` but `!can_view` -> 403, and action `can_run` MUST NOT be called before `can_view`.
    let calls_before = ACTION_CAN_RUN_CALLS.load(Ordering::SeqCst);
    get(&app, Some(&viewer), &path(hidden_rec.id)).await.assert_status(403);
    get(&app, Some(&list_only), &path(visible_rec.id))
        .await
        .assert_status(403);
    assert_eq!(
        ACTION_CAN_RUN_CALLS.load(Ordering::SeqCst),
        calls_before,
        "header actions must not be evaluated when can_view fails"
    );

    // 4. Authorized `admin` gets title, full infolist data, permitted actions (unsafe link dropped), and version.
    let admin_info = get(&app, Some(&admin), &path(visible_rec.id)).await;
    admin_info.assert_ok();
    let admin_body = admin_info.json();
    assert_schema("InfolistRecord", &admin_body);
    assert_eq!(admin_body["title"], json!("Lan Nguyễn"));
    assert_eq!(admin_body["data"]["sku"], json!("0901234567"));
    assert_eq!(admin_body["can"]["view"], json!(true));
    assert!(admin_body["version"].as_str().is_some_and(|v| v.starts_with("v1:")));
    let action_names: Vec<&str> = admin_body["actions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["name"].as_str().unwrap())
        .collect();
    assert_eq!(action_names, vec!["promote", "open-orders"]);
    assert_eq!(
        admin_body["actions"][1]["url"],
        json!(format!("/admin/orders?q={}", visible_rec.id))
    );

    // 5. Authorized `viewer` only sees actions they may run (`open-orders`, NOT `promote`).
    let viewer_info = get(&app, Some(&viewer), &path(visible_rec.id)).await;
    viewer_info.assert_ok();
    let viewer_body = viewer_info.json();
    assert_schema("InfolistRecord", &viewer_body);
    let viewer_actions: Vec<&str> = viewer_body["actions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["name"].as_str().unwrap())
        .collect();
    assert_eq!(viewer_actions, vec!["open-orders"]);

    // 6. `staff` viewing their own record has no permitted actions -> `actions` key omitted.
    let staff_info = get(&app, Some(&staff), &path(staff_rec.id)).await;
    staff_info.assert_ok();
    let staff_body = staff_info.json();
    assert_schema("InfolistRecord", &staff_body);
    assert_eq!(staff_body["title"], json!("Khách Của Staff"));
    assert!(staff_body.get("actions").is_none());

    // 7. Executing action from quick view with `expected_version` works, stale version returns 409,
    //    and unauthorized viewer gets 403.
    let version = admin_body["version"].as_str().unwrap().to_owned();
    app.post("/admin/_action/quick-products/promote")
        .acting_as(&viewer)
        .json(json!({ "key": visible_rec.id.to_string(), "expected_version": version }))
        .await
        .assert_status(403);
    app.post("/admin/_action/quick-products/promote")
        .acting_as(&admin)
        .json(json!({ "key": visible_rec.id.to_string(), "expected_version": version }))
        .await
        .assert_ok();
    // Same stale version now returns 409 conflict.
    app.post("/admin/_action/quick-products/promote")
        .acting_as(&admin)
        .json(json!({ "key": visible_rec.id.to_string(), "expected_version": version }))
        .await
        .assert_status(409);
}

#[laravel::test(app = app)]
async fn hidden_or_masked_first_column_never_leaks_into_infolist_or_title(app: Application) {
    let admin = user("admin").await;
    let cat = common::category("Bí mật").await;
    let rec = common::product("Nguyễn Văn A", "079195001234", &cat, Some(&admin), true).await;

    // `_rows` masks `sku` as `********1234` and never leaks raw `079195001234`.
    let rows = get(&app, Some(&admin), "/secret/_rows/secret-items").await;
    rows.assert_ok();
    assert!(!rows.text().contains("079195001234"), "raw id_card leaked in _rows");
    assert_eq!(rows.json()["data"][0]["sku"], json!("********1234"));

    // `_infolist` omits `sku` (hidden from infolist) AND `title` skips it for the next readable column —
    // zero occurrence of `079195001234` anywhere in the response body!
    let info = get(
        &app,
        Some(&admin),
        &format!("/secret/_infolist/secret-items/{}", rec.id),
    )
    .await;
    info.assert_ok();
    let raw_body = info.text();
    assert!(
        !raw_body.contains("079195001234"),
        "hidden/masked column leaked in _infolist response: {raw_body}"
    );
    let body = info.json();
    assert_schema("InfolistRecord", &body);
    assert_eq!(body["title"], json!("Nguyễn Văn A"));
    assert_eq!(rows.json()["data"][0]["_title"], json!("Nguyễn Văn A"));
    assert!(body["data"].get("sku").is_none());
    assert_eq!(body["data"]["name"], json!("Nguyễn Văn A"));
}

#[laravel::test(app = app)]
async fn embedded_tables_strip_quick_view_and_trashed_records_omit_custom_actions(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;

    let live_cake = create!(Cake {
        name: "Bông lan".to_owned(),
        owner_id: Some(admin.id),
    })
    .await
    .expect("live cake");
    let mut trashed_cake = create!(Cake {
        name: "Su kem cũ".to_owned(),
        owner_id: Some(admin.id),
    })
    .await
    .expect("trashed cake");
    update!(trashed_cake {
        deleted_at: Timestamp::now()
    })
    .await
    .expect("soft delete cake");
    create!(Slice {
        cake_id: live_cake.id,
        label: "Miếng 1".to_owned(),
    })
    .await
    .expect("slice");

    // 1. RelationManager inherits QuickSliceResource (which has quick_view): stripped in schema & rows!
    let cake_view = get(
        &app,
        Some(&admin),
        &format!("/admin/_schema?page=cakes/{}", live_cake.id),
    )
    .await;
    cake_view.assert_ok();
    let cake_view_body = cake_view.json();
    assert!(
        cake_view_body["relations"][0]["table"].get("quick_view").is_none(),
        "RelationManager must strip quick_view: {cake_view_body}"
    );
    let rel_rows = get(
        &app,
        Some(&admin),
        &format!("/admin/_relations/cakes/{}/slices/_rows", live_cake.id),
    )
    .await;
    rel_rows.assert_ok();
    assert!(
        rel_rows.json()["data"][0]["_can"].get("view").is_none(),
        "RelationManager rows must not emit _can.view from stripped quick_view"
    );

    // 2. CustomPage PageTable strips `quick_view` in schema & rows!
    let ops = get(&app, Some(&admin), "/admin/_schema?page=ops").await;
    ops.assert_ok();
    let ops_body = ops.json();
    assert!(
        ops_body["blocks"][0]["table"].get("quick_view").is_none(),
        "CustomPage PageTable must strip quick_view: {ops_body}"
    );

    // 3. Soft-deleted record opens in `_infolist` with `trashed: true`, `delete: false`, and NO custom actions;
    //    live record includes custom action `bake`; out-of-scope staff gets `404`.
    let live_info = get(&app, Some(&admin), &format!("/admin/_infolist/cakes/{}", live_cake.id)).await;
    live_info.assert_ok();
    let live_body = live_info.json();
    assert_schema("InfolistRecord", &live_body);
    assert_eq!(live_body["title"], json!("Bông lan"));
    assert_eq!(live_body["actions"][0]["name"], json!("bake"));

    let trashed_info = get(
        &app,
        Some(&admin),
        &format!("/admin/_infolist/cakes/{}", trashed_cake.id),
    )
    .await;
    trashed_info.assert_ok();
    let trashed_body = trashed_info.json();
    assert_schema("InfolistRecord", &trashed_body);
    assert_eq!(trashed_body["can"]["trashed"], json!(true));
    assert_eq!(trashed_body["can"]["delete"], json!(false));
    assert_eq!(trashed_body["can"]["restore"], json!(true));
    assert_eq!(trashed_body["can"]["force_delete"], json!(true));
    assert!(
        trashed_body.get("actions").is_none(),
        "trashed record must not expose custom actions: {trashed_body}"
    );

    get(&app, Some(&staff), &format!("/admin/_infolist/cakes/{}", live_cake.id))
        .await
        .assert_status(404);
}
