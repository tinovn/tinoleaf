//! Integration, security, and boot-check tests for schema v1.10 / Tinoleaf 0.2.4 server features:
//! 1. `Panel::chrome_color` in `Boot` and `Page`, plus boot validation.
//! 2. Link actions (`Action::url`, `Action::new_tab`) on table rows, relation rows, table widgets,
//!    and edit/view page headers; `can_run` gating before URL evaluation, trash suppression,
//!    safe relative URL checks, `POST _action` returning `404`, and boot checks.
//! 3. `RelationManager::hidden_on_edit` (`has_many` and `belongs_to_many`), view vs edit page
//!    visibility, `_relations` endpoints, and infolist boot check.
//! 4. Empty-state link actions (`Table::empty_action` and parent-aware `RelationManager::empty_action`),
//!    overrides/omission on `None` or unsafe URLs, and boot checks.

mod common;

use std::sync::atomic::{AtomicUsize, Ordering};

use laravel::db::Builder;
use laravel::model::{BelongsToMany, Column, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{Category, CategoryResource, TestRenderer, User, assert_schema, can_use_panel, configure_with, user};

#[model(table = "v19_parents")]
pub struct V10Parent {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "v19_items")]
pub struct V10Item {
    pub id: u64,
    pub parent_id: Option<u64>,
    pub name: String,
    pub code: String,
    pub link_url: Option<String>,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "combos")]
pub struct V10Combo {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many]
    pub categories: BelongsToMany<Category>,
}

#[laravel::input(fills = V10Parent)]
#[validate(authenticated)]
pub struct ParentInput {
    #[validate(required)]
    pub name: String,
}

#[laravel::input(fills = V10Item)]
#[validate(authenticated)]
pub struct CreateItemInput {
    pub parent_id: Option<u64>,
    #[validate(required)]
    pub name: String,
    #[validate(required)]
    pub code: String,
    pub link_url: Option<String>,
}

#[laravel::input(fills = V10Item)]
#[validate(authenticated)]
pub struct UpdateItemInput {
    pub parent_id: Sometimes<Option<u64>>,
    #[validate(required)]
    pub name: Sometimes<String>,
    #[validate(required)]
    pub code: Sometimes<String>,
    pub link_url: Sometimes<Option<String>>,
}

#[laravel::input(fills = V10Combo)]
#[validate(authenticated)]
pub struct ComboInput {
    #[validate(required)]
    pub name: String,
}

static ROW_URL_CALLS: AtomicUsize = AtomicUsize::new(0);
static HEADER_URL_CALLS: AtomicUsize = AtomicUsize::new(0);

fn extract_boot_json(html: &str) -> Value {
    let marker = "data-boot=\"";
    let start = html.find(marker).expect("data-boot attribute") + marker.len();
    let end = html[start..].find('"').expect("closing quote for data-boot");
    let escaped = &html[start..start + end];
    let unescaped = escaped
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&");
    serde_json::from_str(&unescaped).expect("valid Boot JSON")
}

/// Resource with link actions (row + page header), soft deletes, and static `Table::empty_action`.
struct LinkItemResource;

impl Resource for LinkItemResource {
    type Model = V10Item;
    type User = User;
    type CreateInput = CreateItemInput;
    type UpdateInput = UpdateItemInput;

    const SLUG: &'static str = "v10-items";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mục"
    }

    fn plural_label() -> &'static str {
        "Mục"
    }

    fn table(table: Table<V10Item>) -> Table<V10Item> {
        table
            .column(TextColumn::make(V10Item::name).label("Tên").sortable())
            .column(TextColumn::make(V10Item::code).label("Mã").mono())
            .action(ViewAction)
            .action(EditAction)
            .action(DeleteAction)
            .action(RestoreAction)
            .action(
                Action::make("open-link", "Mở liên kết")
                    .icon(Icon::Globe)
                    .can_run(|user: &User, item: &V10Item| user.role == "admin" && !item.code.starts_with("DENY"))
                    .url(|item: &V10Item| {
                        item.link_url.as_deref().map(|u| {
                            if u == "SENTINEL_NUL" {
                                "/a\u{0000}b".to_owned()
                            } else {
                                u.to_owned()
                            }
                        })
                    })
                    .new_tab(),
            )
            .action(
                Action::make("run-regular", "Thao tác thường")
                    .can_run(|user: &User, _item: &V10Item| user.role == "admin")
                    .handle(|_ctx, item: V10Item| async move { Ok(ActionOutcome::success(item.name)) }),
            )
            .empty_action("Xem danh mục", "/admin/categories")
            .empty_state("Chưa có mục", Some("Tạo mục mới hoặc xem danh mục."))
    }

    fn form(form: Form<V10Item>) -> Form<V10Item> {
        form.field(TextInput::make(V10Item::name).label("Tên").required())
            .field(TextInput::make(V10Item::code).label("Mã").required())
            .field(TextInput::make(V10Item::link_url).label("Liên kết"))
    }

    fn infolist(infolist: Infolist<V10Item>) -> Infolist<V10Item> {
        infolist
            .entry(TextEntry::make(V10Item::name).label("Tên"))
            .entry(TextEntry::make(V10Item::code).label("Mã"))
    }

    fn soft_delete_column() -> Option<Column<V10Item, Option<Timestamp>>> {
        Some(V10Item::deleted_at)
    }

    fn query(_user: &User) -> Builder<V10Item> {
        V10Item::query()
    }

    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "viewer")
    }

    fn can_view(user: &User, _record: &V10Item) -> bool {
        matches!(user.role.as_str(), "admin" | "viewer")
    }

    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_update(user: &User, _record: &V10Item) -> bool {
        user.role == "admin"
    }

    fn can_delete(user: &User, _record: &V10Item) -> bool {
        user.role == "admin"
    }

    fn can_restore(user: &User, _record: &V10Item) -> bool {
        user.role == "admin"
    }

    async fn create(input: CreateItemInput) -> laravel::Result<V10Item> {
        create!(V10Item { ..input }).await
    }

    async fn update(mut record: V10Item, input: UpdateItemInput) -> laravel::Result<V10Item> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: V10Item) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn header_actions() -> Vec<ResourceAction<V10Item, User>> {
        vec![
            Action::make("open-parent", "Mở cha")
                .icon(Icon::Tag)
                .can_run(|user: &User, item: &V10Item| user.role == "admin" && !item.code.starts_with("DENY"))
                .url(|item: &V10Item| {
                    item.link_url.as_deref().map(|u| {
                        if u == "SENTINEL_NUL" {
                            "/a\u{0000}b".to_owned()
                        } else {
                            u.to_owned()
                        }
                    })
                })
                .new_tab()
                .into(),
            Action::make("header-regular", "Ghi chú")
                .can_run(|user: &User, _item: &V10Item| user.role == "admin")
                .handle(|_ctx, item: V10Item| async move { Ok(ActionOutcome::success(item.name)) })
                .into(),
        ]
    }
}

/// Dedicated resource for verifying that URL closures are NEVER invoked when `can_run` is false or the row is trashed.
struct CountingLinkResource;

impl Resource for CountingLinkResource {
    type Model = V10Item;
    type User = User;
    type CreateInput = CreateItemInput;
    type UpdateInput = UpdateItemInput;

    const SLUG: &'static str = "counting-items";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mục đếm"
    }

    fn plural_label() -> &'static str {
        "Mục đếm"
    }

    fn table(table: Table<V10Item>) -> Table<V10Item> {
        table
            .column(TextColumn::make(V10Item::name).label("Tên"))
            .action(ViewAction)
            .action(EditAction)
            .action(RestoreAction)
            .action(
                Action::make("count-row", "Mở dòng")
                    .can_run(|user: &User, item: &V10Item| user.role == "admin" && item.code == "ALLOW")
                    .url(|item: &V10Item| {
                        ROW_URL_CALLS.fetch_add(1, Ordering::SeqCst);
                        item.link_url.clone()
                    }),
            )
    }

    fn form(form: Form<V10Item>) -> Form<V10Item> {
        form.field(TextInput::make(V10Item::name).label("Tên").required())
    }

    fn infolist(infolist: Infolist<V10Item>) -> Infolist<V10Item> {
        infolist.entry(TextEntry::make(V10Item::name).label("Tên"))
    }

    fn soft_delete_column() -> Option<Column<V10Item, Option<Timestamp>>> {
        Some(V10Item::deleted_at)
    }

    fn query(_user: &User) -> Builder<V10Item> {
        V10Item::query()
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(user: &User, _record: &V10Item) -> bool {
        can_use_panel(user)
    }

    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_update(user: &User, _record: &V10Item) -> bool {
        user.role == "admin"
    }

    fn can_delete(user: &User, _record: &V10Item) -> bool {
        user.role == "admin"
    }

    fn can_restore(user: &User, _record: &V10Item) -> bool {
        user.role == "admin"
    }

    async fn create(input: CreateItemInput) -> laravel::Result<V10Item> {
        create!(V10Item { ..input }).await
    }

    async fn update(mut record: V10Item, input: UpdateItemInput) -> laravel::Result<V10Item> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: V10Item) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn header_actions() -> Vec<ResourceAction<V10Item, User>> {
        vec![
            Action::make("count-header", "Mở đầu trang")
                .can_run(|user: &User, item: &V10Item| user.role == "admin" && item.code == "ALLOW")
                .url(|item: &V10Item| {
                    HEADER_URL_CALLS.fetch_add(1, Ordering::SeqCst);
                    item.link_url.clone()
                })
                .into(),
        ]
    }
}

/// Resource whose table has a normal custom action but NO link action (to assert `_action_urls` is omitted).
struct RegularOnlyItemResource;

impl Resource for RegularOnlyItemResource {
    type Model = V10Item;
    type User = User;
    type CreateInput = CreateItemInput;
    type UpdateInput = UpdateItemInput;

    const SLUG: &'static str = "regular-items";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mục thường"
    }

    fn plural_label() -> &'static str {
        "Mục thường"
    }

    fn table(table: Table<V10Item>) -> Table<V10Item> {
        table.column(TextColumn::make(V10Item::name).label("Tên")).action(
            Action::make("ping", "Ping")
                .can_run(|user: &User, _item: &V10Item| user.role == "admin")
                .handle(|_ctx, item: V10Item| async move { Ok(ActionOutcome::success(item.name)) }),
        )
    }

    fn form(form: Form<V10Item>) -> Form<V10Item> {
        form.field(TextInput::make(V10Item::name).label("Tên").required())
    }

    fn query(_user: &User) -> Builder<V10Item> {
        V10Item::query()
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(user: &User, _record: &V10Item) -> bool {
        can_use_panel(user)
    }

    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_update(user: &User, _record: &V10Item) -> bool {
        user.role == "admin"
    }

    fn can_delete(user: &User, _record: &V10Item) -> bool {
        user.role == "admin"
    }

    async fn create(input: CreateItemInput) -> laravel::Result<V10Item> {
        create!(V10Item { ..input }).await
    }

    async fn update(mut record: V10Item, input: UpdateItemInput) -> laravel::Result<V10Item> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: V10Item) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Parent with a `hidden_on_edit` + `allow_on_view` `has_many` relation and parent-aware `empty_action` cases.
struct HiddenRelParentResource;

impl Resource for HiddenRelParentResource {
    type Model = V10Parent;
    type User = User;
    type CreateInput = ParentInput;
    type UpdateInput = ParentInput;

    const SLUG: &'static str = "v10-parents";
    const ICON: Icon = Icon::Layers;

    fn label() -> &'static str {
        "nhóm"
    }

    fn plural_label() -> &'static str {
        "Nhóm"
    }

    fn table(table: Table<V10Parent>) -> Table<V10Parent> {
        table.column(TextColumn::make(V10Parent::name).label("Tên"))
    }

    fn form(form: Form<V10Parent>) -> Form<V10Parent> {
        form.field(TextInput::make(V10Parent::name).label("Tên").required())
    }

    fn infolist(infolist: Infolist<V10Parent>) -> Infolist<V10Parent> {
        infolist.entry(TextEntry::make(V10Parent::name).label("Tên"))
    }

    fn query(_user: &User) -> Builder<V10Parent> {
        V10Parent::query()
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(user: &User, _record: &V10Parent) -> bool {
        can_use_panel(user)
    }

    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_update(user: &User, _record: &V10Parent) -> bool {
        user.role == "admin"
    }

    fn can_delete(user: &User, _record: &V10Parent) -> bool {
        user.role == "admin"
    }

    async fn create(input: ParentInput) -> laravel::Result<V10Parent> {
        create!(V10Parent { ..input }).await
    }

    async fn update(mut record: V10Parent, input: ParentInput) -> laravel::Result<V10Parent> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: V10Parent) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn relations() -> Vec<RelationManager<V10Parent, User>> {
        vec![
            RelationManager::has_many::<LinkItemResource>("items", V10Item::parent_id)
                .title("Mục con")
                .hidden_on_edit()
                .allow_on_view()
                .form(|f| {
                    f.field(TextInput::make(V10Item::name).label("Tên").required())
                        .field(TextInput::make(V10Item::code).label("Mã").required())
                })
                .empty_action("Tạo mục cho nhóm", |parent: &V10Parent| {
                    match parent.name.as_str() {
                        "none" => None,
                        "bad" => Some("javascript:alert(1)".into()),
                        _ => Some(format!("/admin/v10-items/create?parent={}", parent.id)),
                    }
                })
                .into(),
        ]
    }
}

/// Parent with visible relation on edit + view, testing parent-aware `empty_action` override on both `has_many` and `belongs_to_many`.
struct ComboEmptyActionResource;

impl Resource for ComboEmptyActionResource {
    type Model = V10Combo;
    type User = User;
    type CreateInput = ComboInput;
    type UpdateInput = ComboInput;

    const SLUG: &'static str = "v10-combos";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "combo"
    }

    fn plural_label() -> &'static str {
        "Combo"
    }

    fn table(table: Table<V10Combo>) -> Table<V10Combo> {
        table.column(TextColumn::make(V10Combo::name).label("Tên"))
    }

    fn form(form: Form<V10Combo>) -> Form<V10Combo> {
        form.field(TextInput::make(V10Combo::name).label("Tên").required())
    }

    fn infolist(infolist: Infolist<V10Combo>) -> Infolist<V10Combo> {
        infolist.entry(TextEntry::make(V10Combo::name).label("Tên"))
    }

    fn query(_user: &User) -> Builder<V10Combo> {
        V10Combo::query()
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(user: &User, _record: &V10Combo) -> bool {
        can_use_panel(user)
    }

    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_update(user: &User, _record: &V10Combo) -> bool {
        user.role == "admin"
    }

    fn can_delete(user: &User, _record: &V10Combo) -> bool {
        user.role == "admin"
    }

    async fn create(input: ComboInput) -> laravel::Result<V10Combo> {
        create!(V10Combo { ..input }).await
    }

    async fn update(mut record: V10Combo, input: ComboInput) -> laravel::Result<V10Combo> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: V10Combo) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn relations() -> Vec<RelationManager<V10Combo, User>> {
        vec![
            // Dynamic empty_action overrides static Table::empty_action on both edit and view pages.
            RelationManager::belongs_to_many::<CategoryResource, _>("categories", V10Combo::categories, Category::name)
                .title("Danh mục")
                .table(|t| {
                    t.column(TextColumn::make(Category::name).label("Tên"))
                        .empty_state("Chưa gắn danh mục", Some("Gắn danh mục cho combo."))
                        .empty_action("Nút tĩnh bị đè", "/admin/static-fallback")
                })
                .empty_action("Mở danh mục cho combo", |combo: &V10Combo| {
                    match combo.name.as_str() {
                        "none" => None,
                        "bad" => Some("//evil.example/steal".into()),
                        _ => Some(format!("/admin/categories?combo={}", combo.id)),
                    }
                })
                .into(),
            // Static Table::empty_action preserved when relation has no dynamic empty_action.
            RelationManager::belongs_to_many::<CategoryResource, _>(
                "static-categories",
                V10Combo::categories,
                Category::name,
            )
            .title("Danh mục tĩnh")
            .hidden_on_edit()
            .table(|t| {
                t.column(TextColumn::make(Category::name).label("Tên"))
                    .empty_state("Chưa có danh mục", None)
                    .empty_action("Xem danh mục", "/admin/categories")
            })
            .into(),
        ]
    }
}

fn app_with_chrome() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new()
        .panel(|| {
            Panel::make("admin")
                .path("/admin")
                .brand("Tiệm bánh Lá")
                .brand_color("#0f766e")
                .chrome_color("#134e4a")
                .access(can_use_panel)
                .resource::<CategoryResource>()
                .resource::<LinkItemResource>()
                .resource::<HiddenRelParentResource>()
                .resource::<ComboEmptyActionResource>()
                .widget(
                    TableWidget::<LinkItemResource>::latest("latest-v10-items", 5)
                        .title("Mục mới")
                        .column(TextColumn::make(V10Item::name).label("Tên")),
                )
        })
        .panel(|| {
            Panel::make("plain")
                .path("/plain")
                .brand("Không màu khung")
                .access(can_use_panel)
                .resource::<RegularOnlyItemResource>()
        });
    configure_with(provider).create()
}

fn app_for_counting() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .brand("Đếm gọi URL")
            .access(can_use_panel)
            .resource::<CountingLinkResource>()
    });
    configure_with(provider).create()
}

#[laravel::test(app = app_with_chrome)]
async fn chrome_color_appears_in_boot_and_page_and_is_absent_when_unset(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;

    let shell = app.get("/admin").await;
    shell.assert_ok();
    let boot = extract_boot_json(&shell.text());
    assert_schema("Boot", &boot);
    assert_eq!(boot["panel"]["brand"]["color"], json!("#0f766e"));
    assert_eq!(boot["panel"]["brand"]["chrome_color"], json!("#134e4a"));

    let page = app.get("/admin/_schema?page=").acting_as(&admin).await;
    page.assert_ok();
    assert_schema("Page", &page.json());
    assert_eq!(page.json()["panel"]["brand"]["color"], json!("#0f766e"));
    assert_eq!(page.json()["panel"]["brand"]["chrome_color"], json!("#134e4a"));

    // Panel without chrome_color omits the key in both Boot and Page.
    let plain_shell = app.get("/plain").await;
    plain_shell.assert_ok();
    let plain_boot = extract_boot_json(&plain_shell.text());
    assert_schema("Boot", &plain_boot);
    assert!(plain_boot["panel"]["brand"].get("chrome_color").is_none());

    let plain_page = app.get("/plain/_schema?page=").acting_as(&admin).await;
    plain_page.assert_ok();
    assert_schema("Page", &plain_page.json());
    assert!(plain_page.json()["panel"]["brand"].get("chrome_color").is_none());

    Ok(())
}

#[laravel::test(app = app_with_chrome)]
async fn row_and_header_link_actions_enforce_can_run_trash_and_url_safety(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;
    let viewer = user("viewer").await;

    let ok_item = create!(V10Item {
        name: "Hợp lệ",
        code: "OK-1",
        link_url: Some("/admin/categories/1/edit".to_owned()),
    })
    .await?;
    let none_item = create!(V10Item {
        name: "Không URL",
        code: "NONE-1",
        link_url: None::<String>,
    })
    .await?;
    let denied_item = create!(V10Item {
        name: "Cấm chạy",
        code: "DENY-1",
        link_url: Some("/admin/categories/2/edit".to_owned()),
    })
    .await?;
    let trashed_item = create!(V10Item {
        name: "Trong thùng rác",
        code: "TRASH-1",
        link_url: Some("/admin/categories/3/edit".to_owned()),
        deleted_at: Some(laravel::now()),
    })
    .await?;

    // 1. Table schema emits link: true, new_tab: true, no url, plus static empty_state.action.
    let list_schema = app.get("/admin/_schema?page=v10-items").acting_as(&admin).await;
    list_schema.assert_ok();
    assert_schema("Page", &list_schema.json());
    let link_def = list_schema.json()["table"]["actions"]
        .as_array()
        .unwrap()
        .iter()
        .find(|a| a["name"] == "open-link")
        .expect("open-link row action")
        .clone();
    assert_eq!(link_def["link"], json!(true));
    assert_eq!(link_def["new_tab"], json!(true));
    assert!(link_def.get("url").is_none());
    assert_eq!(
        list_schema.json()["table"]["empty_state"]["action"],
        json!({ "label": "Xem danh mục", "url": "/admin/categories" })
    );

    // 2. Rows with ?trashed=with: ok_item has true + _action_urls; none/denied/trashed have false + no _action_urls.
    let rows_res = app.get("/admin/_rows/v10-items?trashed=with").acting_as(&admin).await;
    rows_res.assert_ok();
    assert_schema("Rows", &rows_res.json());
    let rows = rows_res.json()["data"].as_array().unwrap().clone();
    let find_row = |id: u64| {
        rows.iter()
            .find(|r| r["_key"] == json!(id.to_string()))
            .expect("row present")
            .clone()
    };

    let r_ok = find_row(ok_item.id);
    assert_eq!(r_ok["_can"]["actions"]["open-link"], json!(true));
    assert_eq!(r_ok["_action_urls"]["open-link"], json!("/admin/categories/1/edit"));

    let r_none = find_row(none_item.id);
    assert_eq!(r_none["_can"]["actions"]["open-link"], json!(false));
    assert!(r_none.get("_action_urls").is_none());

    let r_denied = find_row(denied_item.id);
    assert_eq!(r_denied["_can"]["actions"]["open-link"], json!(false));
    assert!(r_denied.get("_action_urls").is_none());

    let r_trashed = find_row(trashed_item.id);
    assert_eq!(r_trashed["_can"]["trashed"], json!(true));
    assert_eq!(r_trashed["_can"]["actions"]["open-link"], json!(false));
    assert!(r_trashed.get("_action_urls").is_none());

    // 3. TableWidget shares `project`, so it also carries `_action_urls` for permitted live rows.
    let widget = app.get("/admin/_widgets/latest-v10-items").acting_as(&admin).await;
    widget.assert_ok();
    assert_schema("TableWidgetData", &widget.json());
    let widget_ok = widget.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["_key"] == json!(ok_item.id.to_string()))
        .expect("ok item in widget")
        .clone();
    assert_eq!(widget_ok["_can"]["actions"]["open-link"], json!(true));
    assert_eq!(
        widget_ok["_action_urls"]["open-link"],
        json!("/admin/categories/1/edit")
    );

    // 4. Table without link actions omits `_action_urls` entirely.
    let plain_rows = app.get("/plain/_rows/regular-items").acting_as(&admin).await;
    plain_rows.assert_ok();
    assert_schema("Rows", &plain_rows.json());
    for row in plain_rows.json()["data"].as_array().unwrap() {
        assert!(row.get("_action_urls").is_none(), "{row}");
    }

    // 5. Unsafe URLs are dropped on both rows and page headers.
    let too_long = format!("/{}", "a".repeat(2048)); // 2049 chars
    let unsafe_urls = [
        "javascript:alert(1)",
        "//evil.example",
        "/a\\b",
        "/a b",
        "http://x",
        too_long.as_str(),
        "SENTINEL_NUL",
        "/a\nb",
        "/a\u{007f}b",
    ];
    for (idx, bad) in unsafe_urls.iter().enumerate() {
        let item = create!(V10Item {
            name: format!("Bad {idx}"),
            code: format!("BAD-{idx}"),
            link_url: Some((*bad).to_owned()),
        })
        .await?;

        let edit_page = app
            .get(format!("/admin/_schema?page=v10-items/{}/edit", item.id))
            .acting_as(&admin)
            .await;
        edit_page.assert_ok();
        assert_schema("Page", &edit_page.json());
        let actions = edit_page.json()["actions"].as_array().unwrap().clone();
        assert!(
            !actions.iter().any(|a| a["name"] == "open-parent"),
            "unsafe URL {bad:?} leaked into edit Page.actions"
        );
    }
    let bad_rows = app.get("/admin/_rows/v10-items?per_page=50").acting_as(&admin).await;
    bad_rows.assert_ok();
    assert_schema("Rows", &bad_rows.json());
    for row in bad_rows.json()["data"].as_array().unwrap() {
        if row["code"].as_str().unwrap_or_default().starts_with("BAD-") {
            assert_eq!(row["_can"]["actions"]["open-link"], json!(false), "{row}");
            assert!(row.get("_action_urls").is_none(), "{row}");
        }
    }

    // 6. Page.actions on edit and view pages: present with `url` when allowed + valid; absent on None or can_run=false.
    for path in [
        format!("/admin/_schema?page=v10-items/{}/edit", ok_item.id),
        format!("/admin/_schema?page=v10-items/{}", ok_item.id),
    ] {
        let page = app.get(&path).acting_as(&admin).await;
        page.assert_ok();
        assert_schema("Page", &page.json());
        let open_parent = page.json()["actions"]
            .as_array()
            .unwrap()
            .iter()
            .find(|a| a["name"] == "open-parent")
            .expect("open-parent header link action")
            .clone();
        assert_eq!(open_parent["link"], json!(true));
        assert_eq!(open_parent["new_tab"], json!(true));
        assert_eq!(open_parent["url"], json!("/admin/categories/1/edit"));
    }

    for path in [
        format!("/admin/_schema?page=v10-items/{}/edit", none_item.id),
        format!("/admin/_schema?page=v10-items/{}", none_item.id),
        format!("/admin/_schema?page=v10-items/{}/edit", denied_item.id),
        format!("/admin/_schema?page=v10-items/{}", denied_item.id),
    ] {
        let page = app.get(&path).acting_as(&admin).await;
        page.assert_ok();
        assert_schema("Page", &page.json());
        let actions = page.json()["actions"].as_array().unwrap().clone();
        assert!(
            !actions.iter().any(|a| a["name"] == "open-parent"),
            "open-parent must be absent on {path}"
        );
    }

    // Viewer cannot run open-parent on view page either.
    let viewer_page = app
        .get(format!("/admin/_schema?page=v10-items/{}", ok_item.id))
        .acting_as(&viewer)
        .await;
    viewer_page.assert_ok();
    assert!(viewer_page.json().get("actions").is_none());

    // 7. POST _action to link actions returns 404 before body validation or resource permissions.
    for action_name in ["open-link", "open-parent"] {
        app.post(format!("/admin/_action/v10-items/{action_name}"))
            .acting_as(&admin)
            .json(json!({ "key": ok_item.id.to_string() }))
            .await
            .assert_status(404);

        // Invalid ActionRequest shape (would be 422 on a runnable action) and non-JSON body still get 404 before body reading!
        app.post(format!("/admin/_action/v10-items/{action_name}"))
            .acting_as(&admin)
            .json(json!({ "key": 123, "ids": "wrong", "data": 42 }))
            .await
            .assert_status(404);

        app.post(format!("/admin/_action/v10-items/{action_name}"))
            .acting_as(&admin)
            .header("content-type", "text/plain")
            .body("{not valid json")
            .await
            .assert_status(404);

        // Even for a staff user who does not have can_view_any on v10-items!
        let staff = user("staff").await;
        app.post(format!("/admin/_action/v10-items/{action_name}"))
            .acting_as(&staff)
            .json(json!({ "key": ok_item.id.to_string() }))
            .await
            .assert_status(404);
    }

    Ok(())
}

#[laravel::test(app = app_for_counting)]
async fn url_closure_is_never_called_when_can_run_is_false_or_row_is_trashed(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;
    let viewer = user("viewer").await;

    let denied = create!(V10Item {
        name: "Cấm",
        code: "DENY",
        link_url: Some("/admin/target".to_owned()),
    })
    .await?;
    let trashed = create!(V10Item {
        name: "Rác",
        code: "ALLOW",
        link_url: Some("/admin/target".to_owned()),
        deleted_at: Some(laravel::now()),
    })
    .await?;
    let allowed = create!(V10Item {
        name: "Cho phép",
        code: "ALLOW",
        link_url: Some("/admin/target".to_owned()),
    })
    .await?;

    ROW_URL_CALLS.store(0, Ordering::SeqCst);
    HEADER_URL_CALLS.store(0, Ordering::SeqCst);

    // Viewer fails can_run for every row -> 0 URL calls.
    app.get("/admin/_rows/counting-items?trashed=with")
        .acting_as(&viewer)
        .await
        .assert_ok();
    assert_eq!(ROW_URL_CALLS.load(Ordering::SeqCst), 0);

    // Admin sees 3 rows (denied, trashed, allowed): ONLY `allowed` calls the URL closure (1 call).
    app.get("/admin/_rows/counting-items?trashed=with")
        .acting_as(&admin)
        .await
        .assert_ok();
    assert_eq!(ROW_URL_CALLS.load(Ordering::SeqCst), 1);

    // Trashed-only query: 0 URL calls.
    let trashed_only = app
        .get("/admin/_rows/counting-items?trashed=only")
        .acting_as(&admin)
        .await;
    trashed_only.assert_ok();
    assert_eq!(ROW_URL_CALLS.load(Ordering::SeqCst), 1);
    assert_eq!(trashed_only.json()["data"][0]["_key"], json!(trashed.id.to_string()));
    assert_eq!(
        trashed_only.json()["data"][0]["_can"]["actions"]["count-row"],
        json!(false)
    );

    // Page.actions: denied item on edit & view -> 0 header URL calls.
    app.get(format!("/admin/_schema?page=counting-items/{}/edit", denied.id))
        .acting_as(&admin)
        .await
        .assert_ok();
    app.get(format!("/admin/_schema?page=counting-items/{}", denied.id))
        .acting_as(&admin)
        .await
        .assert_ok();
    app.get(format!("/admin/_schema?page=counting-items/{}", allowed.id))
        .acting_as(&viewer)
        .await
        .assert_ok();
    assert_eq!(HEADER_URL_CALLS.load(Ordering::SeqCst), 0);

    // Allowed item for admin -> 1 header URL call.
    app.get(format!("/admin/_schema?page=counting-items/{}/edit", allowed.id))
        .acting_as(&admin)
        .await
        .assert_ok();
    assert_eq!(HEADER_URL_CALLS.load(Ordering::SeqCst), 1);

    Ok(())
}

#[laravel::test(app = app_with_chrome)]
async fn hidden_on_edit_hides_relation_on_edit_and_keeps_it_on_view_and_endpoints(
    app: Application,
) -> laravel::Result<()> {
    let admin = user("admin").await;

    let parent_a = create!(V10Parent { name: "alpha" }).await?;
    let parent_b = create!(V10Parent { name: "beta" }).await?;
    let parent_none = create!(V10Parent { name: "none" }).await?;
    let parent_bad = create!(V10Parent { name: "bad" }).await?;

    // Edit page omits `relations` key completely when all relations are `hidden_on_edit`.
    let edit_page = app
        .get(format!("/admin/_schema?page=v10-parents/{}/edit", parent_a.id))
        .acting_as(&admin)
        .await;
    edit_page.assert_ok();
    assert_schema("Page", &edit_page.json());
    assert!(
        edit_page.json().get("relations").is_none(),
        "edit page must omit hidden_on_edit relation: {}",
        edit_page.json()
    );

    // View page keeps the relation with `allow_on_view` (`can.create == true`) and parent-specific empty_action.
    let view_a = app
        .get(format!("/admin/_schema?page=v10-parents/{}", parent_a.id))
        .acting_as(&admin)
        .await;
    view_a.assert_ok();
    assert_schema("Page", &view_a.json());
    let rel_a = &view_a.json()["relations"][0];
    assert_eq!(rel_a["name"], json!("items"));
    assert_eq!(rel_a["can"]["create"], json!(true));
    assert_eq!(
        rel_a["table"]["empty_state"]["action"],
        json!({
            "label": "Tạo mục cho nhóm",
            "url": format!("/admin/v10-items/create?parent={}", parent_a.id)
        })
    );

    // Different parent produces a different URL.
    let view_b = app
        .get(format!("/admin/_schema?page=v10-parents/{}", parent_b.id))
        .acting_as(&admin)
        .await;
    view_b.assert_ok();
    assert_schema("Page", &view_b.json());
    assert_eq!(
        view_b.json()["relations"][0]["table"]["empty_state"]["action"]["url"],
        json!(format!("/admin/v10-items/create?parent={}", parent_b.id))
    );

    // Closure returning None omits empty_state.action (even though LinkItemResource::table has a static empty_action!).
    let view_none = app
        .get(format!("/admin/_schema?page=v10-parents/{}", parent_none.id))
        .acting_as(&admin)
        .await;
    view_none.assert_ok();
    assert_schema("Page", &view_none.json());
    assert!(
        view_none.json()["relations"][0]["table"]["empty_state"]
            .get("action")
            .is_none()
    );

    // Closure returning unsafe URL omits empty_state.action.
    let view_bad = app
        .get(format!("/admin/_schema?page=v10-parents/{}", parent_bad.id))
        .acting_as(&admin)
        .await;
    view_bad.assert_ok();
    assert_schema("Page", &view_bad.json());
    assert!(
        view_bad.json()["relations"][0]["table"]["empty_state"]
            .get("action")
            .is_none()
    );

    // `_relations` endpoints stay active for a `hidden_on_edit` relation.
    let child = create!(V10Item {
        parent_id: Some(parent_a.id),
        name: "Con của A",
        code: "C-1",
        link_url: Some("/admin/categories/1".to_owned()),
    })
    .await?;
    let rel_rows = app
        .get(format!("/admin/_relations/v10-parents/{}/items/_rows", parent_a.id))
        .acting_as(&admin)
        .await;
    rel_rows.assert_ok();
    assert_schema("Rows", &rel_rows.json());
    assert_eq!(rel_rows.json()["data"][0]["_key"], json!(child.id.to_string()));
    assert_eq!(
        rel_rows.json()["data"][0]["_action_urls"]["open-link"],
        json!("/admin/categories/1")
    );

    Ok(())
}

#[laravel::test(app = app_with_chrome)]
async fn relation_empty_action_computes_per_parent_url_on_edit_and_view_pages(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;

    let combo_1 = create!(V10Combo { name: "combo-1" }).await?;
    let combo_2 = create!(V10Combo { name: "combo-2" }).await?;
    let combo_none = create!(V10Combo { name: "none" }).await?;
    let combo_bad = create!(V10Combo { name: "bad" }).await?;

    // Edit page has only `categories` (`static-categories` is `hidden_on_edit`), with per-parent URL overriding static fallback.
    for combo in [&combo_1, &combo_2] {
        let edit_page = app
            .get(format!("/admin/_schema?page=v10-combos/{}/edit", combo.id))
            .acting_as(&admin)
            .await;
        edit_page.assert_ok();
        assert_schema("Page", &edit_page.json());
        let rels = edit_page.json()["relations"].as_array().unwrap().clone();
        assert_eq!(rels.len(), 1);
        assert_eq!(rels[0]["name"], json!("categories"));
        assert_eq!(
            rels[0]["table"]["empty_state"]["action"],
            json!({
                "label": "Mở danh mục cho combo",
                "url": format!("/admin/categories?combo={}", combo.id)
            })
        );

        let view_page = app
            .get(format!("/admin/_schema?page=v10-combos/{}", combo.id))
            .acting_as(&admin)
            .await;
        view_page.assert_ok();
        assert_schema("Page", &view_page.json());
        let view_rels = view_page.json()["relations"].as_array().unwrap().clone();
        assert_eq!(view_rels.len(), 2);
        assert_eq!(
            view_rels[0]["table"]["empty_state"]["action"]["url"],
            json!(format!("/admin/categories?combo={}", combo.id))
        );
        // Second relation has no dynamic empty_action -> preserves its static Table::empty_action.
        assert_eq!(
            view_rels[1]["table"]["empty_state"]["action"],
            json!({ "label": "Xem danh mục", "url": "/admin/categories" })
        );
    }

    // `None` and unsafe URL both clear the static fallback button on edit and view.
    for combo in [&combo_none, &combo_bad] {
        for suffix in ["/edit", ""] {
            let page = app
                .get(format!("/admin/_schema?page=v10-combos/{}{suffix}", combo.id))
                .acting_as(&admin)
                .await;
            page.assert_ok();
            assert_schema("Page", &page.json());
            assert!(
                page.json()["relations"][0]["table"]["empty_state"]
                    .get("action")
                    .is_none(),
                "expected no action for combo {} on {suffix}: {}",
                combo.name,
                page.json()["relations"][0]["table"]["empty_state"]
            );
        }
    }

    Ok(())
}

// ---------- Boot check tests ----------

macro_rules! boot_resource {
    ($name:ident, $slug:literal, table = $table:expr, header = $header:expr) => {
        struct $name;

        impl Resource for $name {
            type Model = V10Item;
            type User = User;
            type CreateInput = CreateItemInput;
            type UpdateInput = UpdateItemInput;
            const SLUG: &'static str = $slug;
            const ICON: Icon = Icon::Cube;

            fn label() -> &'static str {
                "mục"
            }
            fn plural_label() -> &'static str {
                "Mục"
            }
            fn table(table: Table<V10Item>) -> Table<V10Item> {
                $table(table)
            }
            fn form(form: Form<V10Item>) -> Form<V10Item> {
                form.field(TextInput::make(V10Item::name))
            }
            fn query(_user: &User) -> Builder<V10Item> {
                V10Item::query()
            }
            fn can_view_any(user: &User) -> bool {
                user.role == "admin"
            }
            fn can_view(user: &User, _record: &V10Item) -> bool {
                user.role == "admin"
            }
            fn can_create(user: &User) -> bool {
                user.role == "admin"
            }
            fn can_update(user: &User, _record: &V10Item) -> bool {
                user.role == "admin"
            }
            fn can_delete(user: &User, _record: &V10Item) -> bool {
                user.role == "admin"
            }
            async fn create(input: CreateItemInput) -> laravel::Result<V10Item> {
                create!(V10Item { ..input }).await
            }
            async fn update(mut record: V10Item, input: UpdateItemInput) -> laravel::Result<V10Item> {
                update!(record { ..input }).await?;
                Ok(record)
            }
            async fn delete(record: V10Item) -> laravel::Result<()> {
                record.delete().await?;
                Ok(())
            }
            fn header_actions() -> Vec<ResourceAction<V10Item, User>> {
                $header
            }
        }
    };
}

fn check_panel_with<R: Resource<User = User>>() -> Result<(), String> {
    Panel::make("admin")
        .access(can_use_panel)
        .resource::<R>()
        .check()
        .map_err(|err| err.to_string())
}

#[test]
fn boot_check_rejects_invalid_chrome_color_and_accepts_hex6() {
    assert_eq!(
        Panel::<User>::make("admin")
            .chrome_color("#0f2a6e")
            .access(can_use_panel)
            .check(),
        Ok(())
    );
    assert_eq!(
        Panel::<User>::make("admin")
            .chrome_color("#ABCDEF")
            .access(can_use_panel)
            .check(),
        Ok(())
    );
    for bad in ["", "#fff", "0f2a6e", "#0f2a6g", "#0f2a6e00", "rgb(0,0,0)"] {
        let err = Panel::<User>::make("admin")
            .chrome_color(bad)
            .access(can_use_panel)
            .check()
            .expect_err(&format!("expected chrome_color {bad:?} to fail"));
        assert!(err.to_string().contains("chrome_color"), "{err}");
    }
}

boot_resource!(
    ValidLinkOnlyResource,
    "valid-link",
    table = |t: Table<V10Item>| t.column(TextColumn::make(V10Item::name)).action(
        Action::make("go", "Đi tới")
            .can_run(|_u: &User, _m: &V10Item| true)
            .url(|m: &V10Item| Some(format!("/admin/items/{}", m.id)))
            .new_tab()
    ),
    header = vec![]
);

boot_resource!(
    LinkWithHandleResource,
    "link-handle",
    table = |t: Table<V10Item>| t.column(TextColumn::make(V10Item::name)).action(
        Action::make("go", "Đi tới")
            .can_run(|_u: &User, _m: &V10Item| true)
            .url(|m: &V10Item| Some(format!("/admin/items/{}", m.id)))
            .handle(|_ctx, m: V10Item| async move { Ok(ActionOutcome::success(m.name)) })
    ),
    header = vec![]
);

boot_resource!(
    LinkWithFieldResource,
    "link-field",
    table = |t: Table<V10Item>| t.column(TextColumn::make(V10Item::name)),
    header = vec![
        Action::make("go", "Đi tới")
            .can_run(|_u: &User, _m: &V10Item| true)
            .field(TextInput::make_untyped("note").label("Ghi chú"))
            .url(|m: &V10Item| Some(format!("/admin/items/{}", m.id)))
            .into()
    ]
);

boot_resource!(
    LinkWithConfirmResource,
    "link-confirm",
    table = |t: Table<V10Item>| t.column(TextColumn::make(V10Item::name)).action(
        Action::make("go", "Đi tới")
            .can_run(|_u: &User, _m: &V10Item| true)
            .confirm("Xác nhận?", "Mô tả")
            .url(|m: &V10Item| Some(format!("/admin/items/{}", m.id)))
    ),
    header = vec![]
);

boot_resource!(
    LinkWithConfirmLabelResource,
    "link-confirm-label",
    table = |t: Table<V10Item>| t.column(TextColumn::make(V10Item::name)),
    header = vec![
        Action::make("go", "Đi tới")
            .can_run(|_u: &User, _m: &V10Item| true)
            .confirm_label("Đi ngay")
            .url(|m: &V10Item| Some(format!("/admin/items/{}", m.id)))
            .into()
    ]
);

boot_resource!(
    NewTabWithoutUrlResource,
    "new-tab-no-url",
    table = |t: Table<V10Item>| t.column(TextColumn::make(V10Item::name)).action(
        Action::make("go", "Đi tới")
            .can_run(|_u: &User, _m: &V10Item| true)
            .new_tab()
            .handle(|_ctx, m: V10Item| async move { Ok(ActionOutcome::success(m.name)) })
    ),
    header = vec![]
);

boot_resource!(
    LinkWithoutCanRunResource,
    "link-no-can-run",
    table = |t: Table<V10Item>| t.column(TextColumn::make(V10Item::name)).action(
        Action::<V10Item, User>::make("go", "Đi tới").url(|m: &V10Item| Some(format!("/admin/items/{}", m.id)))
    ),
    header = vec![]
);

#[test]
fn boot_check_enforces_link_action_rules() {
    assert_eq!(check_panel_with::<ValidLinkOnlyResource>(), Ok(()));

    let err = check_panel_with::<LinkWithHandleResource>().unwrap_err();
    assert!(err.contains(".url(..)") && err.contains(".handle(..)"), "{err}");

    let err = check_panel_with::<LinkWithFieldResource>().unwrap_err();
    assert!(err.contains(".url(..)") && err.contains(".field(..)"), "{err}");

    let err = check_panel_with::<LinkWithConfirmResource>().unwrap_err();
    assert!(err.contains(".url(..)") && err.contains("confirm"), "{err}");

    let err = check_panel_with::<LinkWithConfirmLabelResource>().unwrap_err();
    assert!(err.contains(".url(..)") && err.contains("confirm"), "{err}");

    let err = check_panel_with::<NewTabWithoutUrlResource>().unwrap_err();
    assert!(err.contains(".new_tab()") && err.contains(".url(..)"), "{err}");

    let err = check_panel_with::<LinkWithoutCanRunResource>().unwrap_err();
    assert!(err.contains("can_run"), "{err}");
}

struct HiddenHasManyNoInfolist;

impl Resource for HiddenHasManyNoInfolist {
    type Model = V10Parent;
    type User = User;
    type CreateInput = ParentInput;
    type UpdateInput = ParentInput;
    const SLUG: &'static str = "no-info-parent";
    const ICON: Icon = Icon::Layers;

    fn label() -> &'static str {
        "nhóm"
    }
    fn plural_label() -> &'static str {
        "Nhóm"
    }
    fn table(table: Table<V10Parent>) -> Table<V10Parent> {
        table.column(TextColumn::make(V10Parent::name))
    }
    fn form(form: Form<V10Parent>) -> Form<V10Parent> {
        form.field(TextInput::make(V10Parent::name))
    }
    fn query(_user: &User) -> Builder<V10Parent> {
        V10Parent::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &V10Parent) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &V10Parent) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &V10Parent) -> bool {
        true
    }
    async fn create(input: ParentInput) -> laravel::Result<V10Parent> {
        create!(V10Parent { ..input }).await
    }
    async fn update(mut record: V10Parent, input: ParentInput) -> laravel::Result<V10Parent> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V10Parent) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
    fn relations() -> Vec<RelationManager<V10Parent, User>> {
        vec![
            RelationManager::has_many::<ValidLinkOnlyResource>("items", V10Item::parent_id)
                .hidden_on_edit()
                .into(),
        ]
    }
}

struct HiddenBtmNoInfolist;

impl Resource for HiddenBtmNoInfolist {
    type Model = V10Combo;
    type User = User;
    type CreateInput = ComboInput;
    type UpdateInput = ComboInput;
    const SLUG: &'static str = "no-info-combo";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "combo"
    }
    fn plural_label() -> &'static str {
        "Combo"
    }
    fn table(table: Table<V10Combo>) -> Table<V10Combo> {
        table.column(TextColumn::make(V10Combo::name))
    }
    fn form(form: Form<V10Combo>) -> Form<V10Combo> {
        form.field(TextInput::make(V10Combo::name))
    }
    fn query(_user: &User) -> Builder<V10Combo> {
        V10Combo::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &V10Combo) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &V10Combo) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &V10Combo) -> bool {
        true
    }
    async fn create(input: ComboInput) -> laravel::Result<V10Combo> {
        create!(V10Combo { ..input }).await
    }
    async fn update(mut record: V10Combo, input: ComboInput) -> laravel::Result<V10Combo> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V10Combo) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
    fn relations() -> Vec<RelationManager<V10Combo, User>> {
        vec![
            RelationManager::belongs_to_many::<CategoryResource, _>("cats", V10Combo::categories, Category::name)
                .hidden_on_edit()
                .into(),
        ]
    }
}

#[test]
fn boot_check_rejects_hidden_on_edit_without_infolist() {
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<ValidLinkOnlyResource>()
        .resource::<HiddenHasManyNoInfolist>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("hidden_on_edit") && err.contains("infolist"), "{err}");

    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<CategoryResource>()
        .resource::<HiddenBtmNoInfolist>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("hidden_on_edit") && err.contains("infolist"), "{err}");
}

boot_resource!(
    TableEmptyActionNoState,
    "empty-no-state",
    table = |t: Table<V10Item>| t
        .column(TextColumn::make(V10Item::name))
        .empty_action("Xem thêm", "/admin/categories"),
    header = vec![]
);

boot_resource!(
    TableEmptyActionBlankLabel,
    "empty-blank-lbl",
    table = |t: Table<V10Item>| t
        .column(TextColumn::make(V10Item::name))
        .empty_state("Trống", None)
        .empty_action("   ", "/admin/categories"),
    header = vec![]
);

boot_resource!(
    TableEmptyActionLongLabel,
    "empty-long-lbl",
    table = |t: Table<V10Item>| t
        .column(TextColumn::make(V10Item::name))
        .empty_state("Trống", None)
        .empty_action("a".repeat(61), "/admin/categories"),
    header = vec![]
);

boot_resource!(
    TableEmptyActionExact60Label,
    "empty-60-lbl",
    table = |t: Table<V10Item>| t
        .column(TextColumn::make(V10Item::name))
        .empty_state("Trống", None)
        .empty_action("ă".repeat(60), "/admin/categories"),
    header = vec![]
);

boot_resource!(
    TableEmptyActionBadUrl,
    "empty-bad-url",
    table = |t: Table<V10Item>| t
        .column(TextColumn::make(V10Item::name))
        .empty_state("Trống", None)
        .empty_action("Xem", "javascript:alert(1)"),
    header = vec![]
);

boot_resource!(
    TableEmptyActionProtoRelUrl,
    "empty-proto-url",
    table = |t: Table<V10Item>| t
        .column(TextColumn::make(V10Item::name))
        .empty_state("Trống", None)
        .empty_action("Xem", "//evil.example"),
    header = vec![]
);

struct RelEmptyActionNoState;

impl Resource for RelEmptyActionNoState {
    type Model = V10Parent;
    type User = User;
    type CreateInput = ParentInput;
    type UpdateInput = ParentInput;
    const SLUG: &'static str = "rel-empty-no-state";
    const ICON: Icon = Icon::Layers;

    fn label() -> &'static str {
        "nhóm"
    }
    fn plural_label() -> &'static str {
        "Nhóm"
    }
    fn table(table: Table<V10Parent>) -> Table<V10Parent> {
        table.column(TextColumn::make(V10Parent::name))
    }
    fn form(form: Form<V10Parent>) -> Form<V10Parent> {
        form.field(TextInput::make(V10Parent::name))
    }
    fn query(_user: &User) -> Builder<V10Parent> {
        V10Parent::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &V10Parent) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &V10Parent) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &V10Parent) -> bool {
        true
    }
    async fn create(input: ParentInput) -> laravel::Result<V10Parent> {
        create!(V10Parent { ..input }).await
    }
    async fn update(mut record: V10Parent, input: ParentInput) -> laravel::Result<V10Parent> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V10Parent) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
    fn relations() -> Vec<RelationManager<V10Parent, User>> {
        vec![
            RelationManager::has_many::<ValidLinkOnlyResource>("items", V10Item::parent_id)
                .empty_action("Xem", |p: &V10Parent| Some(format!("/admin/items?p={}", p.id)))
                .into(),
        ]
    }
}

struct RelEmptyActionBadLabel;

impl Resource for RelEmptyActionBadLabel {
    type Model = V10Combo;
    type User = User;
    type CreateInput = ComboInput;
    type UpdateInput = ComboInput;
    const SLUG: &'static str = "rel-empty-bad-label";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "combo"
    }
    fn plural_label() -> &'static str {
        "Combo"
    }
    fn table(table: Table<V10Combo>) -> Table<V10Combo> {
        table.column(TextColumn::make(V10Combo::name))
    }
    fn form(form: Form<V10Combo>) -> Form<V10Combo> {
        form.field(TextInput::make(V10Combo::name))
    }
    fn query(_user: &User) -> Builder<V10Combo> {
        V10Combo::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &V10Combo) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &V10Combo) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &V10Combo) -> bool {
        true
    }
    async fn create(input: ComboInput) -> laravel::Result<V10Combo> {
        create!(V10Combo { ..input }).await
    }
    async fn update(mut record: V10Combo, input: ComboInput) -> laravel::Result<V10Combo> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V10Combo) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
    fn relations() -> Vec<RelationManager<V10Combo, User>> {
        vec![
            RelationManager::belongs_to_many::<CategoryResource, _>("cats", V10Combo::categories, Category::name)
                .table(|t| t.column(TextColumn::make(Category::name)).empty_state("Trống", None))
                .empty_action("x".repeat(61), |_c: &V10Combo| Some("/admin/categories".into()))
                .into(),
        ]
    }
}

struct RelTableStaticBadUrl;

impl Resource for RelTableStaticBadUrl {
    type Model = V10Combo;
    type User = User;
    type CreateInput = ComboInput;
    type UpdateInput = ComboInput;
    const SLUG: &'static str = "rel-table-bad-url";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "combo"
    }
    fn plural_label() -> &'static str {
        "Combo"
    }
    fn table(table: Table<V10Combo>) -> Table<V10Combo> {
        table.column(TextColumn::make(V10Combo::name))
    }
    fn form(form: Form<V10Combo>) -> Form<V10Combo> {
        form.field(TextInput::make(V10Combo::name))
    }
    fn query(_user: &User) -> Builder<V10Combo> {
        V10Combo::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &V10Combo) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &V10Combo) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &V10Combo) -> bool {
        true
    }
    async fn create(input: ComboInput) -> laravel::Result<V10Combo> {
        create!(V10Combo { ..input }).await
    }
    async fn update(mut record: V10Combo, input: ComboInput) -> laravel::Result<V10Combo> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V10Combo) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
    fn relations() -> Vec<RelationManager<V10Combo, User>> {
        vec![
            RelationManager::belongs_to_many::<CategoryResource, _>("cats", V10Combo::categories, Category::name)
                .table(|t| {
                    t.column(TextColumn::make(Category::name))
                        .empty_state("Trống", None)
                        .empty_action("Xem", "http://evil.example")
                })
                .into(),
        ]
    }
}

#[test]
fn boot_check_enforces_empty_action_rules_on_tables_and_relations() {
    assert_eq!(check_panel_with::<TableEmptyActionExact60Label>(), Ok(()));

    let err = check_panel_with::<TableEmptyActionNoState>().unwrap_err();
    assert!(err.contains("empty_action") && err.contains("empty_state"), "{err}");

    let err = check_panel_with::<TableEmptyActionBlankLabel>().unwrap_err();
    assert!(err.contains("empty_action") && err.contains("1 to 60"), "{err}");

    let err = check_panel_with::<TableEmptyActionLongLabel>().unwrap_err();
    assert!(err.contains("empty_action") && err.contains("1 to 60"), "{err}");

    let err = check_panel_with::<TableEmptyActionBadUrl>().unwrap_err();
    assert!(err.contains("empty_action") && err.contains("URL"), "{err}");

    let err = check_panel_with::<TableEmptyActionProtoRelUrl>().unwrap_err();
    assert!(err.contains("empty_action") && err.contains("URL"), "{err}");

    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<ValidLinkOnlyResource>()
        .resource::<RelEmptyActionNoState>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("empty_action") && err.contains("empty_state"), "{err}");

    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<CategoryResource>()
        .resource::<RelEmptyActionBadLabel>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("empty_action") && err.contains("1 to 60"), "{err}");

    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<CategoryResource>()
        .resource::<RelTableStaticBadUrl>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("empty_action") && err.contains("URL"), "{err}");
}
