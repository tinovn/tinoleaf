//! Phase 10: Optimistic concurrency checks (`Resource::CONFLICT_CHECK`, `schema/v1` 1.19).
//!
//! Covers:
//! - Boot check forbidding reserved `_expected_version` form field name.
//! - 100% backward compatibility when `CONFLICT_CHECK = false` (no `version` / `_version`).
//! - All 4 write paths (`PATCH _records`, `PATCH _cell`, single-record `POST _action`, `has_many` `_relations`),
//!   soft compatibility when `_expected_version` is omitted, and `belongs_to_many` + `Repeater` version shifts.
//! - Security ordering (`404` scope and `403` `can_update` / `can_run` / `trashed` strictly beat `409` and `422`)
//!   and `409 RecordConflictError` data filtering (`!can_view`, `visible_when`, `sensitive_fields`, out-of-scope
//!   `belongs_to` masked to `null` + `belongs_to_many` filtered by `TargetResource::query(user)`).
//! - Same-second rapid updates (MySQL `DATETIME(0)` immunity) and concurrent `FOR UPDATE` race serialization.

mod common;

use common::{Category, CategoryResource, User, assert_schema, can_use_panel, category, user};
use laravel::db::{Builder, Json};
use laravel::model::{BelongsToMany, Column, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

#[model(table = "cell_tags")]
pub struct ConflictTag {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "cell_items")]
pub struct ConflictItem {
    pub id: u64,
    pub category_id: u64,
    pub name: String,
    pub branch: String,
    pub price: i64,
    pub stock: i32,
    pub status: String,
    pub on_sale: bool,
    pub promo_note: Option<String>,
    pub items: Option<Json<Value>>,
    pub api_token: Option<String>,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many(
        table = "cell_item_cell_tag",
        foreign_join_key = "cell_item_id",
        related_join_key = "cell_tag_id"
    )]
    pub tags: BelongsToMany<ConflictTag>,
}

#[model(table = "cakes")]
pub struct ConflictCake {
    pub id: u64,
    pub name: String,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "slices")]
pub struct ConflictSlice {
    pub id: u64,
    pub cake_id: u64,
    pub label: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = ConflictTag)]
#[validate(authenticated)]
pub struct SaveConflictTag {
    #[validate(required)]
    pub name: String,
}

#[laravel::input(fills = ConflictItem)]
#[validate(authenticated)]
pub struct NewConflictItem {
    #[validate(required, exists(Category::id))]
    pub category_id: u64,
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(min_value(0))]
    pub price: i64,
    #[validate(min_value(0))]
    pub stock: Sometimes<i32>,
    pub on_sale: Sometimes<bool>,
    pub promo_note: Option<String>,
    #[fill(skip)]
    pub items: Option<Value>,
    pub api_token: Option<String>,
    #[fill(skip)]
    pub tag_ids: Sometimes<Vec<String>>,
}

#[laravel::input(fills = ConflictItem)]
#[validate(authenticated)]
pub struct PatchConflictItem {
    #[validate(required, exists(Category::id))]
    pub category_id: Sometimes<u64>,
    #[validate(required, max_length(120))]
    pub name: Sometimes<String>,
    #[validate(min_value(0))]
    pub price: Sometimes<i64>,
    #[validate(min_value(0))]
    pub stock: Sometimes<i32>,
    pub on_sale: Sometimes<bool>,
    pub promo_note: Sometimes<Option<String>>,
    #[fill(skip)]
    pub items: Sometimes<Option<Value>>,
    pub api_token: Sometimes<Option<String>>,
    #[fill(skip)]
    pub tag_ids: Sometimes<Vec<String>>,
}

#[laravel::input(fills = ConflictCake)]
#[validate(authenticated)]
pub struct SaveConflictCake {
    #[validate(required)]
    pub name: Sometimes<String>,
}

#[laravel::input(fills = ConflictSlice)]
#[validate(authenticated)]
pub struct NewConflictSlice {
    pub cake_id: u64,
    #[validate(required, max_length(80))]
    pub label: String,
}

#[laravel::input(fills = ConflictSlice)]
#[validate(authenticated)]
pub struct PatchConflictSlice {
    pub cake_id: Sometimes<u64>,
    #[validate(required, max_length(80))]
    pub label: Sometimes<String>,
}

fn allow_panel(u: &User) -> bool {
    can_use_panel(u) || u.role == "blind_editor"
}

struct ConflictTagResource;

impl Resource for ConflictTagResource {
    type Model = ConflictTag;
    type User = User;
    type CreateInput = SaveConflictTag;
    type UpdateInput = SaveConflictTag;
    const SLUG: &'static str = "tags";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "nhãn"
    }
    fn plural_label() -> &'static str {
        "Nhãn"
    }
    fn table(table: Table<ConflictTag>) -> Table<ConflictTag> {
        table.column(TextColumn::make(ConflictTag::name).label("Tên"))
    }
    fn form(form: Form<ConflictTag>) -> Form<ConflictTag> {
        form.field(TextInput::make(ConflictTag::name).label("Tên").required())
    }
    fn query(user: &User) -> Builder<ConflictTag> {
        if user.role == "staff" {
            ConflictTag::query().filter(ConflictTag::name.ne("Bí mật"))
        } else {
            ConflictTag::query()
        }
    }
    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_view(user: &User, _: &ConflictTag) -> bool {
        user.role == "admin"
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _: &ConflictTag) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _: &ConflictTag) -> bool {
        user.role == "admin"
    }
    async fn create(input: SaveConflictTag) -> laravel::Result<ConflictTag> {
        create!(ConflictTag { ..input }).await
    }
    async fn update(mut record: ConflictTag, input: SaveConflictTag) -> laravel::Result<ConflictTag> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: ConflictTag) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

struct ConflictItemResource;

impl Resource for ConflictItemResource {
    type Model = ConflictItem;
    type User = User;
    type CreateInput = NewConflictItem;
    type UpdateInput = PatchConflictItem;
    const SLUG: &'static str = "items";
    const ICON: Icon = Icon::Cube;
    const CONFLICT_CHECK: bool = true;

    fn label() -> &'static str {
        "mặt hàng"
    }
    fn plural_label() -> &'static str {
        "Mặt hàng"
    }
    fn table(table: Table<ConflictItem>) -> Table<ConflictItem> {
        table
            .column(TextColumn::make(ConflictItem::name).label("Tên").editable())
            .column(MoneyColumn::make(ConflictItem::price).label("Giá").editable())
            .column(NumberColumn::make(ConflictItem::stock).label("Tồn kho").editable())
            .action(ViewAction)
            .action(EditAction)
            .action(DeleteAction)
            .action(RestoreAction)
            .action(adjust_stock_action())
    }
    fn form(form: Form<ConflictItem>) -> Form<ConflictItem> {
        form.field(TextInput::make(ConflictItem::name).label("Tên").required())
            .field(
                Select::make(ConflictItem::category_id)
                    .label("Danh mục")
                    .relationship(Category::name)
                    .required(),
            )
            .field(MoneyInput::make(ConflictItem::price).label("Giá").required())
            .field(NumberInput::make(ConflictItem::stock).label("Tồn kho").min(0))
            .field(Toggle::make(ConflictItem::on_sale).label("Khuyến mãi").default(false))
            .field(
                TextInput::make(ConflictItem::promo_note)
                    .label("Ghi chú KM")
                    .visible_when(When::eq(ConflictItem::on_sale, true)),
            )
            .field(
                Repeater::make(ConflictItem::items)
                    .label("Quy cách")
                    .field(TextInput::make_untyped("label").label("Nhãn").required()),
            )
            .field(TextInput::make(ConflictItem::api_token).label("API Token"))
            .field(MultiSelect::belongs_to_many("tag_ids", ConflictItem::tags, ConflictTag::name).label("Nhãn"))
    }
    fn infolist(infolist: Infolist<ConflictItem>) -> Infolist<ConflictItem> {
        infolist
            .entry(TextEntry::make(ConflictItem::name).label("Tên"))
            .entry(MoneyEntry::make(ConflictItem::price).label("Giá"))
    }
    fn header_actions() -> Vec<ResourceAction<ConflictItem, User>> {
        vec![adjust_stock_action().into()]
    }
    fn query(user: &User) -> Builder<ConflictItem> {
        if user.role == "staff" {
            ConflictItem::query().filter(ConflictItem::owner_id.eq(user.id))
        } else {
            ConflictItem::query()
        }
    }
    fn can_view_any(user: &User) -> bool {
        allow_panel(user)
    }
    fn can_view(user: &User, _: &ConflictItem) -> bool {
        // `blind_editor` may update and run actions, but may NOT view detail data.
        matches!(user.role.as_str(), "admin" | "staff" | "viewer")
    }
    fn can_create(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_update(user: &User, _: &ConflictItem) -> bool {
        matches!(user.role.as_str(), "admin" | "staff" | "blind_editor")
    }
    fn can_delete(user: &User, _: &ConflictItem) -> bool {
        user.role == "admin"
    }
    fn soft_delete_column() -> Option<Column<ConflictItem, Option<Timestamp>>> {
        Some(ConflictItem::deleted_at)
    }
    fn can_restore(user: &User, _: &ConflictItem) -> bool {
        user.role == "admin"
    }
    async fn create(input: NewConflictItem) -> laravel::Result<ConflictItem> {
        let items = input.items.clone().map(Json);
        create!(ConflictItem { items, ..input }).await
    }
    async fn update(mut record: ConflictItem, input: PatchConflictItem) -> laravel::Result<ConflictItem> {
        let items = input.items.present().cloned().map(|opt| opt.map(Json));
        update!(record { ..input }).await?;
        if let Some(items) = items {
            update!(record { items }).await?;
        }
        Ok(record)
    }
    async fn delete(record: ConflictItem) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn adjust_stock_action() -> Action<ConflictItem, User> {
    Action::make("adjust-stock", "Cộng kho")
        .can_run(|user: &User, _: &ConflictItem| matches!(user.role.as_str(), "admin" | "staff" | "blind_editor"))
        .handle(|_ctx, mut item: ConflictItem| async move {
            let next = item.stock + 5;
            update!(item { stock: next }).await?;
            Ok(ActionOutcome::success("Đã cộng kho"))
        })
}

struct ConflictSliceResource;

impl Resource for ConflictSliceResource {
    type Model = ConflictSlice;
    type User = User;
    type CreateInput = NewConflictSlice;
    type UpdateInput = PatchConflictSlice;
    const SLUG: &'static str = "slices";
    const ICON: Icon = Icon::Cube;
    const CONFLICT_CHECK: bool = true;

    fn label() -> &'static str {
        "miếng bánh"
    }
    fn plural_label() -> &'static str {
        "Miếng bánh"
    }
    fn table(table: Table<ConflictSlice>) -> Table<ConflictSlice> {
        table
            .column(TextColumn::make(ConflictSlice::label).label("Nhãn"))
            .action(EditAction)
    }
    fn form(form: Form<ConflictSlice>) -> Form<ConflictSlice> {
        form.field(TextInput::make(ConflictSlice::label).label("Nhãn").required())
    }
    fn query(_: &User) -> Builder<ConflictSlice> {
        ConflictSlice::query()
    }
    fn can_view_any(u: &User) -> bool {
        allow_panel(u)
    }
    fn can_view(u: &User, _: &ConflictSlice) -> bool {
        matches!(u.role.as_str(), "admin" | "staff")
    }
    fn can_create(u: &User) -> bool {
        matches!(u.role.as_str(), "admin" | "staff")
    }
    fn can_update(u: &User, _: &ConflictSlice) -> bool {
        matches!(u.role.as_str(), "admin" | "staff")
    }
    fn can_delete(u: &User, _: &ConflictSlice) -> bool {
        u.role == "admin"
    }
    async fn create(input: NewConflictSlice) -> laravel::Result<ConflictSlice> {
        create!(ConflictSlice { ..input }).await
    }
    async fn update(mut record: ConflictSlice, input: PatchConflictSlice) -> laravel::Result<ConflictSlice> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: ConflictSlice) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Parent resource with `CONFLICT_CHECK = false` (default off) owning `has_many` `ConflictSliceResource` (`true`).
struct PlainCakeResource;

impl Resource for PlainCakeResource {
    type Model = ConflictCake;
    type User = User;
    type CreateInput = SaveConflictCake;
    type UpdateInput = SaveConflictCake;
    const SLUG: &'static str = "cakes";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "bánh"
    }
    fn plural_label() -> &'static str {
        "Bánh"
    }
    fn table(table: Table<ConflictCake>) -> Table<ConflictCake> {
        table
            .column(TextColumn::make(ConflictCake::name).label("Tên").editable())
            .action(ViewAction)
            .action(EditAction)
    }
    fn form(form: Form<ConflictCake>) -> Form<ConflictCake> {
        form.field(TextInput::make(ConflictCake::name).label("Tên").required())
    }
    fn infolist(infolist: Infolist<ConflictCake>) -> Infolist<ConflictCake> {
        infolist.entry(TextEntry::make(ConflictCake::name).label("Tên"))
    }
    fn relations() -> Vec<RelationManager<ConflictCake, User>> {
        vec![
            RelationManager::has_many::<ConflictSliceResource>("slices", ConflictSlice::cake_id)
                .title("Miếng bánh")
                .form(|f| f.field(TextInput::make(ConflictSlice::label).label("Nhãn").required()))
                .into(),
        ]
    }
    fn query(_: &User) -> Builder<ConflictCake> {
        ConflictCake::query()
    }
    fn can_view_any(u: &User) -> bool {
        allow_panel(u)
    }
    fn can_view(u: &User, _: &ConflictCake) -> bool {
        allow_panel(u)
    }
    fn can_create(u: &User) -> bool {
        u.role == "admin"
    }
    fn can_update(u: &User, _: &ConflictCake) -> bool {
        matches!(u.role.as_str(), "admin" | "staff")
    }
    fn can_delete(u: &User, _: &ConflictCake) -> bool {
        u.role == "admin"
    }
    async fn create(input: SaveConflictCake) -> laravel::Result<ConflictCake> {
        create!(ConflictCake {
            name: input.name.present().cloned().unwrap_or_default()
        })
        .await
    }
    async fn update(mut record: ConflictCake, input: SaveConflictCake) -> laravel::Result<ConflictCake> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: ConflictCake) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn conflict_provider() -> tinoleaf::TinoleafServiceProvider<common::TestRenderer> {
    tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .brand("Tiệm bánh Lá")
            .access(allow_panel)
            .resource::<ConflictItemResource>()
            .resource::<ConflictTagResource>()
            .resource::<CategoryResource>()
            .resource::<PlainCakeResource>()
            .resource::<ConflictSliceResource>()
    })
}

fn app() -> Application {
    common::configure_with(conflict_provider()).create()
}

async fn seed_item(cat: &Category, owner: Option<&User>) -> ConflictItem {
    create!(ConflictItem {
        category_id: cat.id,
        name: "Cà phê rang xay",
        branch: "hn",
        price: 180_000,
        stock: 10,
        status: "active",
        on_sale: false,
        promo_note: Some("Giảm 20% nội bộ".to_owned()),
        items: Some(Json(json!([{ "label": "Gói 250g" }]))),
        api_token: Some("sk_live_secret_999".to_owned()),
        owner_id: owner.map(|u| u.id),
    })
    .await
    .expect("seed item")
}

#[test]
fn panel_check_rejects_reserved_expected_version_field() {
    #[model(table = "cakes")]
    struct BadCake {
        pub id: u64,
        pub _expected_version: String,
    }

    #[laravel::input(fills = BadCake)]
    #[validate(authenticated)]
    struct SaveBadCake {
        pub _expected_version: Sometimes<String>,
    }

    struct BadResource;

    impl Resource for BadResource {
        type Model = BadCake;
        type User = User;
        type CreateInput = SaveBadCake;
        type UpdateInput = SaveBadCake;
        const SLUG: &'static str = "bad-cakes";
        const ICON: Icon = Icon::Cube;

        fn label() -> &'static str {
            "bánh"
        }
        fn plural_label() -> &'static str {
            "Bánh"
        }
        fn table(t: Table<BadCake>) -> Table<BadCake> {
            t.column(TextColumn::make(BadCake::_expected_version))
        }
        fn form(f: Form<BadCake>) -> Form<BadCake> {
            f.field(TextInput::make(BadCake::_expected_version).label("Phiên bản"))
        }
        fn query(_: &User) -> Builder<BadCake> {
            BadCake::query()
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &BadCake) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            false
        }
        fn can_update(_: &User, _: &BadCake) -> bool {
            false
        }
        fn can_delete(_: &User, _: &BadCake) -> bool {
            false
        }
        async fn create(_: SaveBadCake) -> laravel::Result<BadCake> {
            unreachable!()
        }
        async fn update(_: BadCake, _: SaveBadCake) -> laravel::Result<BadCake> {
            unreachable!()
        }
        async fn delete(_: BadCake) -> laravel::Result<()> {
            unreachable!()
        }
    }

    let err = Panel::make("admin")
        .access(|_: &User| true)
        .resource::<BadResource>()
        .check()
        .expect_err("must reject _expected_version");
    assert!(
        err.to_string().contains("_expected_version") && err.to_string().contains("reserved"),
        "unexpected boot error: {err}"
    );
}

#[laravel::test(app = app)]
async fn default_off_emits_no_version_and_reads_are_idempotent(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let cat = category("Cà phê").await;
    let cake = create!(ConflictCake { name: "Bánh su" }).await.unwrap();
    let item = seed_item(&cat, None).await;

    // Resource with CONFLICT_CHECK = false emits no `version` / `_version` anywhere.
    let cake_rec = app
        .get(format!("/admin/_records/cakes/{}", cake.id))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Record", &cake_rec);
    assert!(cake_rec.get("version").is_none());

    let cake_info = app
        .get(format!("/admin/_infolist/cakes/{}", cake.id))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("InfolistRecord", &cake_info);
    assert!(cake_info.get("version").is_none());

    let cake_rows = app.get("/admin/_rows/cakes").acting_as(&admin).await.assert_ok().json();
    assert_schema("Rows", &cake_rows);
    assert!(cake_rows["data"][0].get("_version").is_none());

    // Resource with CONFLICT_CHECK = true emits stable `version` across consecutive reads,
    // and omits `Row._version` for read-only users (`viewer`) and trashed rows.
    let r1 = app
        .get(format!("/admin/_records/items/{}", item.id))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    let r2 = app
        .get(format!("/admin/_records/items/{}", item.id))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Record", &r1);
    let v1 = r1["version"].as_str().expect("version on Record");
    assert_eq!(Some(v1), r2["version"].as_str());

    let viewer_rows = app
        .get("/admin/_rows/items")
        .acting_as(&viewer)
        .await
        .assert_ok()
        .json();
    assert!(
        viewer_rows["data"][0].get("_version").is_none(),
        "read-only viewer row must not carry _version"
    );

    let admin_rows = app.get("/admin/_rows/items").acting_as(&admin).await.assert_ok().json();
    assert_schema("Rows", &admin_rows);
    assert!(admin_rows["data"][0]["_version"].as_str().is_some());
}

#[laravel::test(app = app)]
async fn form_conflict_preserves_both_edits_and_survives_same_second_updates(app: Application) {
    let admin = user("admin").await;
    let cat = category("Cà phê").await;
    let item = seed_item(&cat, None).await;
    let rec_url = format!("/admin/_records/items/{}", item.id);

    let initial = app.get(&rec_url).acting_as(&admin).await.assert_ok().json();
    let v_a = initial["version"].as_str().unwrap().to_owned();

    // Session B updates `price` right away (same second on MySQL DATETIME(0)).
    app.patch(&rec_url)
        .acting_as(&admin)
        .json(json!({ "price": 195_000, "_expected_version": v_a }))
        .await
        .assert_ok();

    let after_b = app.get(&rec_url).acting_as(&admin).await.assert_ok().json();
    let v_b = after_b["version"].as_str().unwrap().to_owned();
    assert_ne!(v_a, v_b, "version must change even within the same second");

    // Session A tries to save `name` with stale `v_a` -> 409 RecordConflictError.
    let conflict_res = app
        .patch(&rec_url)
        .acting_as(&admin)
        .json(json!({ "name": "Cà phê Đặc biệt", "_expected_version": v_a }))
        .await;
    conflict_res.assert_status(409);
    let conflict = conflict_res.json();
    assert_schema("RecordConflictError", &conflict);
    assert_eq!(conflict["current_version"], v_b);
    assert_eq!(conflict["changed_fields"], json!(["price"]));
    assert_eq!(conflict["current_data"]["price"], 195_000);
    assert_eq!(conflict["current_data"]["name"], "Cà phê rang xay");

    // DB was NOT overwritten by Session A.
    let stored = ConflictItem::find(item.id).await.unwrap().unwrap();
    assert_eq!(stored.name, "Cà phê rang xay");
    assert_eq!(stored.price, 195_000);

    // Session A confirms overwrite using `current_version: v_b` and only its dirty field `name` -> 200,
    // keeping BOTH B's `price` and A's `name`!
    app.patch(&rec_url)
        .acting_as(&admin)
        .json(json!({ "name": "Cà phê Đặc biệt", "_expected_version": v_b }))
        .await
        .assert_ok();

    let final_rec = ConflictItem::find(item.id).await.unwrap().unwrap();
    assert_eq!(final_rec.price, 195_000);
    assert_eq!(final_rec.name, "Cà phê Đặc biệt");

    // Malformed `_expected_version` returns 422 on `_expected_version`.
    let bad_tok = app
        .patch(&rec_url)
        .acting_as(&admin)
        .json(json!({ "name": "X", "_expected_version": "not-a-valid-token" }))
        .await;
    bad_tok.assert_status(422);
    assert!(bad_tok.json()["errors"]["_expected_version"].is_array());
}

#[laravel::test(app = app)]
async fn inline_cell_custom_action_joins_repeater_and_has_many_relations_detect_conflicts(app: Application) {
    let admin = user("admin").await;
    let cat = category("Cà phê").await;
    let tag1 = create!(ConflictTag { name: "Bán chạy" }).await.unwrap();
    let tag2 = create!(ConflictTag { name: "Mới về" }).await.unwrap();
    let item = seed_item(&cat, None).await;

    // 1. Inline cell edit (`PATCH /_cell`): 409 returns ONLY the edited cell in `current_data`.
    let rows = app.get("/admin/_rows/items").acting_as(&admin).await.assert_ok().json();
    let v0 = rows["data"][0]["_version"].as_str().unwrap().to_owned();

    app.patch(format!("/admin/_records/items/{}/_cell", item.id))
        .acting_as(&admin)
        .json(json!({ "column": "price", "value": 210_000, "expected_version": v0 }))
        .await
        .assert_ok();

    let stale_cell = app
        .patch(format!("/admin/_records/items/{}/_cell", item.id))
        .acting_as(&admin)
        .json(json!({ "column": "price", "value": 220_000, "expected_version": v0 }))
        .await;
    stale_cell.assert_status(409);
    let cell_body = stale_cell.json();
    assert_schema("RecordConflictError", &cell_body);
    assert_eq!(cell_body["current_data"], json!({ "price": 210_000 }));
    assert_eq!(cell_body["changed_fields"], json!(["price"]));

    // 2. Single-record custom action (`POST /_action/items/adjust-stock`): 409 prevents handler execution.
    let info = app
        .get(format!("/admin/_infolist/items/{}", item.id))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("InfolistRecord", &info);
    let v1 = info["version"].as_str().unwrap().to_owned();

    let stale_act = app
        .post("/admin/_action/items/adjust-stock")
        .acting_as(&admin)
        .json(json!({ "key": item.id.to_string(), "expected_version": v0 }))
        .await;
    stale_act.assert_status(409);
    assert_schema("RecordConflictError", &stale_act.json());
    assert_eq!(ConflictItem::find(item.id).await.unwrap().unwrap().stock, 10);

    app.post("/admin/_action/items/adjust-stock")
        .acting_as(&admin)
        .json(json!({ "key": item.id.to_string(), "expected_version": v1 }))
        .await
        .assert_ok();
    assert_eq!(ConflictItem::find(item.id).await.unwrap().unwrap().stock, 15);

    // 3. `MultiSelect::belongs_to_many` & `Repeater` updates change `version` even when main scalar columns stay untouched.
    let rec_url = format!("/admin/_records/items/{}", item.id);
    let v_before_tags = app.get(&rec_url).acting_as(&admin).await.json()["version"]
        .as_str()
        .unwrap()
        .to_owned();
    app.patch(&rec_url)
        .acting_as(&admin)
        .json(json!({ "tag_ids": [tag1.id.to_string(), tag2.id.to_string()] }))
        .await
        .assert_ok();
    let v_after_tags = app.get(&rec_url).acting_as(&admin).await.json()["version"]
        .as_str()
        .unwrap()
        .to_owned();
    assert_ne!(v_before_tags, v_after_tags, "pivot change must rotate version");

    app.patch(&rec_url)
        .acting_as(&admin)
        .json(json!({ "items": [{ "label": "Gói 500g" }, { "label": "Hộp 1kg" }] }))
        .await
        .assert_ok();
    let v_after_rep = app.get(&rec_url).acting_as(&admin).await.json()["version"]
        .as_str()
        .unwrap()
        .to_owned();
    assert_ne!(v_after_tags, v_after_rep, "repeater change must rotate version");

    // 4. `has_many` child relation (`PATCH /_relations/cakes/{id}/slices/_records/{child_id}`).
    let cake = create!(ConflictCake { name: "Bánh kem" }).await.unwrap();
    let slice = create!(ConflictSlice {
        cake_id: cake.id,
        label: "Miếng 1",
    })
    .await
    .unwrap();

    let rel_rows = app
        .get(format!("/admin/_relations/cakes/{}/slices/_rows", cake.id))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    let v_slice = rel_rows["data"][0]["_version"]
        .as_str()
        .expect("_version on editable has_many row")
        .to_owned();

    let rel_patch_url = format!("/admin/_relations/cakes/{}/slices/_records/{}", cake.id, slice.id);
    app.patch(&rel_patch_url)
        .acting_as(&admin)
        .json(json!({ "label": "Miếng 1B", "_expected_version": v_slice }))
        .await
        .assert_ok();

    let rel_conflict = app
        .patch(&rel_patch_url)
        .acting_as(&admin)
        .json(json!({ "label": "Miếng 1C", "_expected_version": v_slice }))
        .await;
    rel_conflict.assert_status(409);
    let rel_err = rel_conflict.json();
    assert_schema("RecordConflictError", &rel_err);
    assert_eq!(rel_err["current_data"]["label"], "Miếng 1B");
}

#[laravel::test(app = app)]
async fn security_ordering_and_409_payload_redaction_hold(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let blind = user("blind_editor").await;

    let public_cat = category("Cà phê").await;
    let internal_cat = category("Nội bộ").await; // Hidden from `staff` by `CategoryResource::query`.
    let public_tag = create!(ConflictTag { name: "Công khai" }).await.unwrap();
    let secret_tag = create!(ConflictTag { name: "Bí mật" }).await.unwrap(); // Hidden from `staff`.

    let staff_item = seed_item(&public_cat, Some(&staff)).await;
    let other_item = seed_item(&public_cat, None).await; // Outside `staff`'s `query(user)`.

    let staff_url = format!("/admin/_records/items/{}", staff_item.id);
    let other_url = format!("/admin/_records/items/{}", other_item.id);

    let v_staff_0 = app.get(&staff_url).acting_as(&staff).await.assert_ok().json()["version"]
        .as_str()
        .unwrap()
        .to_owned();

    // 1. `404` out-of-scope beats `409` and `422` on all write endpoints.
    for tok in [v_staff_0.as_str(), "malformed-token"] {
        app.patch(&other_url)
            .acting_as(&staff)
            .json(json!({ "name": "Probe", "_expected_version": tok }))
            .await
            .assert_status(404);
        app.patch(format!("{other_url}/_cell"))
            .acting_as(&staff)
            .json(json!({ "column": "price", "value": 100, "expected_version": tok }))
            .await
            .assert_status(404);
        app.post("/admin/_action/items/adjust-stock")
            .acting_as(&staff)
            .json(json!({ "key": other_item.id.to_string(), "expected_version": tok }))
            .await
            .assert_status(404);
    }

    // 2. `403` (`!can_update` / `!can_run`) beats `409` and `422` on all write endpoints.
    for tok in [v_staff_0.as_str(), "malformed-token"] {
        app.patch(&staff_url)
            .acting_as(&viewer)
            .json(json!({ "name": "Probe", "_expected_version": tok }))
            .await
            .assert_status(403);
        app.patch(format!("{staff_url}/_cell"))
            .acting_as(&viewer)
            .json(json!({ "column": "price", "value": 100, "expected_version": tok }))
            .await
            .assert_status(403);
        app.post("/admin/_action/items/adjust-stock")
            .acting_as(&viewer)
            .json(json!({ "key": staff_item.id.to_string(), "expected_version": tok }))
            .await
            .assert_status(403);
    }

    // 3. Admin updates `staff_item` to:
    //    - hidden `category_id` (`internal_cat.id`),
    //    - both `public_tag` and hidden `secret_tag`,
    //    - `on_sale = false` (keeping `promo_note` hidden by `visible_when`),
    //    - rotated `api_token` (`sensitive_fields::Reason::Credential`).
    app.patch(&staff_url)
        .acting_as(&admin)
        .json(json!({
            "category_id": internal_cat.id,
            "price": 240_000,
            "on_sale": false,
            "api_token": "sk_live_rotated_ultra_secret",
            "tag_ids": [public_tag.id.to_string(), secret_tag.id.to_string()],
        }))
        .await
        .assert_ok();

    // 4. `blind_editor` (`can_update = true`, `can_view = false`) receives 409 WITHOUT any data/labels/changed_fields.
    let blind_patch = app
        .patch(&staff_url)
        .acting_as(&blind)
        .json(json!({ "name": "Blind edit", "_expected_version": v_staff_0 }))
        .await;
    blind_patch.assert_status(409);
    let blind_body = blind_patch.json();
    assert_schema("RecordConflictError", &blind_body);
    assert!(blind_body.get("current_data").is_none());
    assert!(blind_body.get("current_labels").is_none());
    assert!(blind_body.get("current_multi_labels").is_none());
    assert!(blind_body.get("changed_fields").is_none());

    let blind_act = app
        .post("/admin/_action/items/adjust-stock")
        .acting_as(&blind)
        .json(json!({ "key": staff_item.id.to_string(), "expected_version": v_staff_0 }))
        .await;
    blind_act.assert_status(409);
    assert!(blind_act.json().get("current_data").is_none());

    // 5. `staff` (`can_view = true`) receives 409 with:
    //    - `promo_note` (`visible_when == false`) stripped,
    //    - `api_token` (`Reason::Credential`) stripped,
    //    - `category_id` masked to `null` without `current_labels.category_id`, while listed in `changed_fields`,
    //    - `tag_ids` containing ONLY `public_tag.id` (never `secret_tag.id`).
    let staff_conflict = app
        .patch(&staff_url)
        .acting_as(&staff)
        .json(json!({ "name": "Staff edit", "_expected_version": v_staff_0 }))
        .await;
    staff_conflict.assert_status(409);
    let body = staff_conflict.json();
    assert_schema("RecordConflictError", &body);

    let data = body["current_data"].as_object().expect("current_data");
    assert!(!data.contains_key("promo_note"), "hidden visible_when field leaked");
    assert!(!data.contains_key("api_token"), "credential field leaked");
    assert_eq!(
        data.get("category_id"),
        Some(&Value::Null),
        "out-of-scope FK must mask to null"
    );
    assert!(
        body.get("current_labels")
            .and_then(Value::as_object)
            .is_none_or(|m| !m.contains_key("category_id")),
        "out-of-scope FK label must not be emitted"
    );
    assert_eq!(
        data.get("tag_ids"),
        Some(&json!([public_tag.id.to_string()])),
        "out-of-scope belongs_to_many key leaked"
    );
    let multi = &body["current_multi_labels"]["tag_ids"];
    assert_eq!(multi, &json!({ public_tag.id.to_string(): "Công khai" }));

    let changed: Vec<&str> = body["changed_fields"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Value::as_str)
        .collect();
    assert!(changed.contains(&"category_id"));
    assert!(changed.contains(&"price"));
    assert!(!changed.contains(&"promo_note"));
    assert!(!changed.contains(&"api_token"));

    // 6. Soft-deleted record rejects stale `PATCH _records` with `403` (never reviving or answering `409`).
    app.delete(&staff_url).acting_as(&admin).await.assert_status(204);
    app.patch(&staff_url)
        .acting_as(&staff)
        .json(json!({ "name": "Revive?", "_expected_version": v_staff_0 }))
        .await
        .assert_status(403);
}

#[laravel::input(fills = ConflictItem)]
#[validate(authenticated)]
pub struct SaveDepConflictItem {
    pub name: Sometimes<String>,
    pub category_id: Sometimes<u64>,
    pub owner_id: Sometimes<Option<u64>>,
    pub branch: Sometimes<String>,
}

struct DepConflictItemResource;

impl Resource for DepConflictItemResource {
    type Model = ConflictItem;
    type User = User;
    type CreateInput = NewConflictItem;
    type UpdateInput = SaveDepConflictItem;
    const SLUG: &'static str = "dep-items";
    const ICON: Icon = Icon::Cube;
    const CONFLICT_CHECK: bool = true;

    fn label() -> &'static str {
        "mục phụ thuộc"
    }
    fn plural_label() -> &'static str {
        "Mục phụ thuộc"
    }
    fn table(table: Table<ConflictItem>) -> Table<ConflictItem> {
        table.column(TextColumn::make(ConflictItem::name).label("Tên"))
    }
    fn form(form: Form<ConflictItem>) -> Form<ConflictItem> {
        form.field(TextInput::make(ConflictItem::name).label("Tên").required())
            // Controlling relationship: `ConflictTagResource` hides `"Bí mật"` (ID 777) from `staff`.
            .field(
                Select::make(ConflictItem::category_id)
                    .label("Nhãn điều khiển")
                    .relationship(ConflictTag::name),
            )
            // Dependent relationship: hidden when real `category_id == "777"`. If `visible_when` mistakenly
            // ran on masked `current_data` (`category_id == null`), `null != "777"` would evaluate to `true`
            // and leak `owner_id` + its `"Cà phê"` label + `changed_fields`!
            .field(
                Select::make(ConflictItem::owner_id)
                    .label("Danh mục phụ thuộc")
                    .relationship(Category::name)
                    .visible_when(When::neq(ConflictItem::category_id, "777")),
            )
            // Dependent scalar: hidden when real `category_id` is filled, even though masked `category_id` is `null`.
            .field(
                TextInput::make(ConflictItem::branch)
                    .label("Chi nhánh phụ thuộc")
                    .visible_when(When::blank(ConflictItem::category_id)),
            )
    }
    fn query(_: &User) -> Builder<ConflictItem> {
        ConflictItem::query()
    }
    fn can_view_any(u: &User) -> bool {
        allow_panel(u)
    }
    fn can_view(u: &User, _: &ConflictItem) -> bool {
        matches!(u.role.as_str(), "admin" | "staff")
    }
    fn can_create(u: &User) -> bool {
        u.role == "admin"
    }
    fn can_update(u: &User, _: &ConflictItem) -> bool {
        matches!(u.role.as_str(), "admin" | "staff")
    }
    fn can_delete(u: &User, _: &ConflictItem) -> bool {
        u.role == "admin"
    }
    async fn create(input: NewConflictItem) -> laravel::Result<ConflictItem> {
        let items = input.items.clone().map(Json);
        create!(ConflictItem { items, ..input }).await
    }
    async fn update(mut record: ConflictItem, input: SaveDepConflictItem) -> laravel::Result<ConflictItem> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: ConflictItem) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn dep_app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .brand("Tiệm bánh Lá")
            .access(allow_panel)
            .resource::<DepConflictItemResource>()
            .resource::<ConflictTagResource>()
            .resource::<CategoryResource>()
    });
    common::configure_with(provider).create()
}

#[laravel::test(app = dep_app)]
async fn visible_when_on_out_of_scope_relationship_uses_real_server_value(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let pub_tag = create!(ConflictTag { name: "Công khai" }).await.unwrap();
    let sec_tag = create!(ConflictTag { name: "Bí mật" }).await.unwrap();
    let conn_name = std::env::var("TINOLEAF_TEST_DB_CONNECTION")
        .ok()
        .filter(|v| !v.is_empty())
        .unwrap_or_else(
            || match std::env::var("TINOLEAF_TEST_DATABASE_URL").unwrap_or_default().as_str() {
                u if u.starts_with("mysql:") || u.starts_with("mariadb:") => "mysql".to_owned(),
                u if u.starts_with("postgres:") || u.starts_with("postgresql:") => "pgsql".to_owned(),
                _ => "sqlite".to_owned(),
            },
        );
    laravel::db::connection(&conn_name)
        .unwrap()
        .query(laravel::db::AssertSqlSafe(format!(
            "UPDATE cell_tags SET id = 777 WHERE id = {}",
            sec_tag.id
        )))
        .statement()
        .await
        .unwrap();

    let pub_cat = category("Cà phê").await;
    let item = seed_item(
        &Category {
            id: pub_tag.id,
            ..pub_cat.clone()
        },
        None,
    )
    .await;
    let rec_url = format!("/admin/_records/dep-items/{}", item.id);

    let v0 = app.get(&rec_url).acting_as(&staff).await.assert_ok().json()["version"]
        .as_str()
        .unwrap()
        .to_owned();

    // Admin rotates controlling relationship `category_id` to out-of-scope tag `777` ("Bí mật"),
    // and sets dependent fields `owner_id` (to in-scope `pub_cat.id`) and `branch` ("hcm").
    app.patch(&rec_url)
        .acting_as(&admin)
        .json(json!({
            "category_id": 777,
            "owner_id": pub_cat.id,
            "branch": "hcm",
        }))
        .await
        .assert_ok();

    let res = app
        .patch(&rec_url)
        .acting_as(&staff)
        .json(json!({ "name": "Sửa bởi staff", "_expected_version": v0 }))
        .await;
    res.assert_status(409);
    let body = res.json();
    assert_schema("RecordConflictError", &body);

    let data = body["current_data"].as_object().expect("current_data");
    assert_eq!(data.get("category_id"), Some(&Value::Null));
    assert!(
        !data.contains_key("owner_id"),
        "dependent relationship hidden by real out-of-scope FK leaked in current_data: {body}"
    );
    assert!(
        !data.contains_key("branch"),
        "dependent field hidden by real out-of-scope FK leaked in current_data: {body}"
    );
    let labels = body.get("current_labels").and_then(Value::as_object);
    assert!(
        labels.is_none_or(|m| !m.contains_key("category_id") && !m.contains_key("owner_id")),
        "hidden dependent or out-of-scope label leaked in current_labels: {body}"
    );
    let changed: Vec<&str> = body["changed_fields"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Value::as_str)
        .collect();
    assert!(changed.contains(&"category_id"));
    assert!(
        !changed.contains(&"owner_id") && !changed.contains(&"branch"),
        "dependent fields hidden by real server value leaked in changed_fields: {changed:?}"
    );
}

fn replace_url_db_name(base_url: &str, new_db: &str) -> String {
    let (without_query, query) = match base_url.split_once('?') {
        Some((prefix, q)) => (prefix, Some(q)),
        None => (base_url, None),
    };
    let slash = without_query.rfind('/').expect("database URL slash");
    let mut out = format!("{}/{new_db}", &without_query[..slash]);
    if let Some(q) = query {
        out.push('?');
        out.push_str(q);
    }
    out
}

fn build_unwrapped_app(db_connection: &str, database_url: &str, with_panel: bool) -> Application {
    let mut builder = Application::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_migrations(common::migrations())
        .with_auth(|auth, _| {
            auth.session::<laravel::model::Users<User>>();
        })
        .with_envs([
            ("APP_ENV", "testing".to_owned()),
            ("DB_CONNECTION", db_connection.to_owned()),
            ("DATABASE_URL", database_url.to_owned()),
            ("BCRYPT_ROUNDS", "4".to_owned()),
            ("CACHE_STORE", "memory".to_owned()),
            ("SESSION_DRIVER", "memory".to_owned()),
            ("QUEUE_CONNECTION", "sync".to_owned()),
            ("MAIL_MAILER", "log".to_owned()),
            ("OTEL_SDK_DISABLED", "true".to_owned()),
        ]);
    if with_panel {
        builder = builder.with_providers(|providers| {
            providers.add(conflict_provider());
        });
    }
    builder.create()
}

#[laravel::test(app = app)]
async fn concurrent_requests_with_same_version_serialize_via_row_lock(sqlite_app: Application) {
    let ext_url = std::env::var("TINOLEAF_TEST_DATABASE_URL").ok().filter(|u| {
        u.starts_with("postgres:")
            || u.starts_with("postgresql:")
            || u.starts_with("mysql:")
            || u.starts_with("mariadb:")
    });

    let Some(base_url) = ext_url else {
        // Default SQLite run.
        let admin = user("admin").await;
        let cat = category("Cà phê").await;
        let item = seed_item(&cat, None).await;
        let rec_url = format!("/admin/_records/items/{}", item.id);
        let v0 = sqlite_app.get(&rec_url).acting_as(&admin).await.assert_ok().json()["version"]
            .as_str()
            .unwrap()
            .to_owned();

        let req_a = sqlite_app
            .patch(&rec_url)
            .acting_as(&admin)
            .json(json!({ "price": 310_000, "_expected_version": v0 }));
        let req_b = sqlite_app
            .patch(&rec_url)
            .acting_as(&admin)
            .json(json!({ "price": 320_000, "_expected_version": v0 }));
        let (res_a, res_b) = tokio::join!(req_a, req_b);
        let mut statuses = [res_a.status().as_u16(), res_b.status().as_u16()];
        statuses.sort_unstable();
        assert_eq!(statuses, [200, 409]);
        return;
    };

    // PostgreSQL 18 / MySQL 8.4: run WITHOUT `.refresh_database()` on a dedicated database so the
    // two concurrent PATCH requests acquire separate pooled TCP connections and contend on real
    // `SELECT ... FOR UPDATE` row locks.
    let db_conn = if base_url.starts_with("mysql:") || base_url.starts_with("mariadb:") {
        "mysql"
    } else {
        "pgsql"
    };
    const RACE_DB: &str = "tinoleaf_lib_p10_rs_race";

    {
        let admin_db_app = build_unwrapped_app(db_conn, &base_url, false);
        admin_db_app
            .scope(async || {
                let conn = laravel::db::connection(db_conn).expect("admin connection");
                conn.query(laravel::db::AssertSqlSafe(format!("DROP DATABASE IF EXISTS {RACE_DB}")))
                    .statement()
                    .await
                    .expect("drop previous race db");
                conn.query(laravel::db::AssertSqlSafe(format!("CREATE DATABASE {RACE_DB}")))
                    .statement()
                    .await
                    .expect("create race db");
            })
            .await;
    }

    let race_url = replace_url_db_name(&base_url, RACE_DB);
    let test_result = {
        let race_app = build_unwrapped_app(db_conn, &race_url, true);
        race_app.command("migrate").await.assert_successful();
        race_app
            .scope(async || -> Result<(), String> {
                let admin = user("admin").await;
                let cat = category("Cà phê").await;
                let item = seed_item(&cat, None).await;
                let rec_url = format!("/admin/_records/items/{}", item.id);

                for round in 0..5_i64 {
                    let v = race_app.get(&rec_url).acting_as(&admin).await.assert_ok().json()["version"]
                        .as_str()
                        .unwrap()
                        .to_owned();
                    let price_a = 310_000 + round * 10_000;
                    let price_b = 315_000 + round * 10_000;

                    let req_a = race_app
                        .patch(&rec_url)
                        .acting_as(&admin)
                        .json(json!({ "price": price_a, "_expected_version": v }));
                    let req_b = race_app
                        .patch(&rec_url)
                        .acting_as(&admin)
                        .json(json!({ "price": price_b, "_expected_version": v }));

                    let (res_a, res_b) = tokio::join!(req_a, req_b);
                    let mut statuses = [res_a.status().as_u16(), res_b.status().as_u16()];
                    statuses.sort_unstable();
                    if statuses != [200, 409] {
                        return Err(format!("round {round}: got statuses {statuses:?}, expected [200, 409]"));
                    }
                    let stored = ConflictItem::find(item.id).await.unwrap().unwrap();
                    if stored.price != price_a && stored.price != price_b {
                        return Err(format!("round {round}: unexpected stored price {}", stored.price));
                    }
                }
                Ok(())
            })
            .await
    };

    {
        let cleanup_app = build_unwrapped_app(db_conn, &base_url, false);
        cleanup_app
            .scope(async || {
                if let Ok(conn) = laravel::db::connection(db_conn) {
                    let _ = conn
                        .query(laravel::db::AssertSqlSafe(format!("DROP DATABASE IF EXISTS {RACE_DB}")))
                        .statement()
                        .await;
                }
            })
            .await;
    }

    if let Err(msg) = test_result {
        panic!("{msg}");
    }
}
