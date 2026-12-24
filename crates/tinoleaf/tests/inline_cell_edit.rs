//! Boot-check and HTTP integration tests for inline cell editing (`schema/v1` 1.15):
//! 1. `Panel::check` rules on `.editable()` and `.editable_options(..)`.
//! 2. `_schema` `Column.editable` enrichment (and stripping on inherited `RelationManager` tables).
//! 3. `_rows` `RowCan.editable_columns` per-row evaluation (`can_update`, `!trashed`, `disabled_when`, `visible_when`).
//! 4. `PATCH {path}/_records/{resource}/{key}/_cell` security ordering (`401`, CSRF `403`, `403` before `400`/`422`,
//!    `404` out-of-scope & trashed, `422` non-editable / condition-locked / form & input validation,
//!    `403` + transaction rollback when update leaves `query(user)`, and preservation of `belongs_to_many` & `Repeater`).

mod common;

use laravel::db::Builder;
use laravel::model::{BelongsToMany, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{
    Category, CategoryResource, TestRenderer, User, assert_schema, can_use_panel, category, configure_with, user,
};

#[model(table = "cell_items")]
pub struct CellItem {
    pub id: u64,
    pub category_id: u64,
    pub name: String,
    pub branch: String,
    pub price: i64,
    pub stock: i32,
    pub status: String,
    pub on_sale: bool,
    pub promo_note: Option<String>,
    pub items: Option<Value>,
    pub api_token: Option<String>,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many]
    pub tags: BelongsToMany<CellTag>,
}

#[model(table = "cell_tags")]
pub struct CellTag {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = CellTag)]
#[validate(authenticated)]
pub struct NewCellTag {
    #[validate(required)]
    pub name: String,
}

#[laravel::input(fills = CellTag)]
#[validate(authenticated)]
pub struct EditCellTag {
    #[validate(required)]
    pub name: Sometimes<String>,
}

#[laravel::input(fills = CellItem)]
#[validate(authenticated)]
pub struct NewCellItem {
    pub category_id: u64,
    #[validate(required, max_length(80))]
    pub name: String,
    #[serde(default = "default_branch")]
    pub branch: String,
    #[validate(min_value(0))]
    pub price: i64,
    pub stock: i32,
    #[serde(default = "default_status")]
    pub status: String,
    #[serde(default)]
    pub on_sale: bool,
    #[validate(max_length(60))]
    pub promo_note: Option<String>,
    #[fill(skip)]
    pub items: Option<Value>,
    #[fill(skip)]
    #[serde(default)]
    pub tag_ids: Vec<String>,
}

fn default_branch() -> String {
    "hn".to_owned()
}

fn default_status() -> String {
    "new".to_owned()
}

#[laravel::input(fills = CellItem)]
#[validate(authenticated)]
pub struct EditCellItem {
    pub category_id: Sometimes<u64>,
    #[validate(required, min_length(3).message("Tên món tối thiểu 3 ký tự."), max_length(80))]
    pub name: Sometimes<String>,
    #[validate(required, one_of(["hn", "hcm"]))]
    pub branch: Sometimes<String>,
    #[validate(required, min_value(0))]
    pub price: Sometimes<i64>,
    // Intentionally omits `min_value(0)` here to prove form `NumberInput::min(0)` still blocks negative values!
    pub stock: Sometimes<i32>,
    #[validate(required)]
    pub status: Sometimes<String>,
    pub on_sale: Sometimes<bool>,
    pub promo_note: Sometimes<Option<String>>,
    #[fill(skip)]
    pub items: Sometimes<Option<Value>>,
    #[fill(skip)]
    pub tag_ids: Sometimes<Vec<String>>,
}

struct CellTagResource;

impl Resource for CellTagResource {
    type Model = CellTag;
    type User = User;
    type CreateInput = NewCellTag;
    type UpdateInput = EditCellTag;
    const SLUG: &'static str = "cell-tags";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "nhãn"
    }
    fn plural_label() -> &'static str {
        "Nhãn"
    }
    fn table(table: Table<CellTag>) -> Table<CellTag> {
        table.column(TextColumn::make(CellTag::name).label("Tên"))
    }
    fn form(form: Form<CellTag>) -> Form<CellTag> {
        form.field(TextInput::make(CellTag::name).label("Tên").required())
    }
    fn query(_user: &User) -> Builder<CellTag> {
        CellTag::query()
    }
    fn can_view_any(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_view(user: &User, _record: &CellTag) -> bool {
        Self::can_view_any(user)
    }
    fn can_create(user: &User) -> bool {
        Self::can_view_any(user)
    }
    fn can_update(user: &User, _record: &CellTag) -> bool {
        Self::can_view_any(user)
    }
    fn can_delete(_user: &User, _record: &CellTag) -> bool {
        false
    }
    async fn create(input: NewCellTag) -> laravel::Result<CellTag> {
        create!(CellTag { ..input }).await
    }
    async fn update(mut record: CellTag, input: EditCellTag) -> laravel::Result<CellTag> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(_record: CellTag) -> laravel::Result<()> {
        Ok(())
    }
}

struct CellItemResource;

impl Resource for CellItemResource {
    type Model = CellItem;
    type User = User;
    type CreateInput = NewCellItem;
    type UpdateInput = EditCellItem;
    const SLUG: &'static str = "cell-items";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mặt hàng"
    }
    fn plural_label() -> &'static str {
        "Mặt hàng"
    }
    fn soft_delete_column() -> Option<laravel::model::Column<CellItem, Option<Timestamp>>> {
        Some(CellItem::deleted_at)
    }

    fn table(table: Table<CellItem>) -> Table<CellItem> {
        table
            .column(
                TextColumn::make(CellItem::name)
                    .label("Tên món")
                    .sortable()
                    .searchable()
                    .editable(),
            )
            .column(TextColumn::make(CellItem::branch).label("Chi nhánh").editable())
            .column(
                MoneyColumn::make(CellItem::price)
                    .label("Giá bán")
                    .vnd()
                    .sortable()
                    .editable(),
            )
            .column(
                NumberColumn::make(CellItem::stock)
                    .label("Tồn kho")
                    .suffix("cái")
                    .editable(),
            )
            .column(
                BadgeColumn::make(CellItem::status)
                    .label("Trạng thái")
                    .option("new", "Mới", Color::Info)
                    .option("ship", "Đang giao", Color::Warning)
                    .option("paid", "Đã thanh toán", Color::Success)
                    .option("cancel", "Đã huỷ", Color::Neutral)
                    .editable_options([("new", "Mới"), ("ship", "Đang giao"), ("paid", "Đã thanh toán")]),
            )
            .column(TextColumn::make(CellItem::promo_note).label("Ghi chú KM").editable())
            .column(ToggleColumn::make(CellItem::on_sale).label("Khuyến mãi").editable())
            .action(EditAction)
            .action(DeleteAction)
            .action(RestoreAction)
            .action(ForceDeleteAction)
    }

    fn form(form: Form<CellItem>) -> Form<CellItem> {
        form.field(
            Select::make(CellItem::category_id)
                .label("Danh mục")
                .relationship(Category::name)
                .required(),
        )
        .field(
            TextInput::make(CellItem::name)
                .label("Tên món")
                .required()
                .max_length(80),
        )
        .field(
            TextInput::make(CellItem::branch)
                .label("Chi nhánh")
                .required()
                .max_length(16),
        )
        .field(
            MoneyInput::make(CellItem::price)
                .label("Giá bán")
                .min(0)
                .max(50_000_000)
                .required()
                .disabled_when(When::eq(CellItem::status, "cancel")),
        )
        .field(
            NumberInput::make(CellItem::stock)
                .label("Tồn kho")
                .min(0)
                .max(10_000)
                .step(1)
                .required(),
        )
        .field(
            Select::make(CellItem::status)
                .label("Trạng thái")
                .options([
                    ("new", "Mới"),
                    ("ship", "Đang giao"),
                    ("paid", "Đã thanh toán"),
                    ("cancel", "Đã huỷ"),
                ])
                .required(),
        )
        .field(
            Toggle::make(CellItem::on_sale)
                .label("Khuyến mãi")
                .disabled_when(When::eq(CellItem::status, "cancel")),
        )
        .field(
            TextInput::make(CellItem::promo_note)
                .label("Ghi chú KM")
                .max_length(60)
                .visible_when(When::eq(CellItem::on_sale, true)),
        )
        .field(
            Repeater::make(CellItem::items)
                .label("Tuỳ chọn")
                .field(TextInput::make_untyped("label").label("Nhãn").required()),
        )
        .field(MultiSelect::belongs_to_many("tag_ids", CellItem::tags, CellTag::name).label("Nhãn"))
    }

    fn query(user: &User) -> Builder<CellItem> {
        if user.role == "staff" {
            // Staff only sees records owned by them in branch "hn".
            CellItem::query()
                .filter(CellItem::owner_id.eq(Some(user.id)))
                .filter(CellItem::branch.eq("hn"))
        } else {
            CellItem::query()
        }
    }

    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff" | "viewer")
    }
    fn can_view(user: &User, _record: &CellItem) -> bool {
        Self::can_view_any(user)
    }
    fn can_create(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_update(user: &User, record: &CellItem) -> bool {
        match user.role.as_str() {
            "admin" => true,
            // Staff cannot update records once paid.
            "staff" => record.owner_id == Some(user.id) && record.status != "paid",
            _ => false,
        }
    }
    fn can_delete(user: &User, _record: &CellItem) -> bool {
        user.role == "admin"
    }

    async fn create(input: NewCellItem) -> laravel::Result<CellItem> {
        let items = input.items.clone();
        create!(CellItem { items: items, ..input }).await
    }

    async fn update(mut record: CellItem, input: EditCellItem) -> laravel::Result<CellItem> {
        let items = input.items.clone();
        update!(record { ..input }).await?;
        if let Sometimes::Present(val) = items {
            update!(record { items: val }).await?;
        }
        Ok(record)
    }

    async fn delete(record: CellItem) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

struct InheritedRelationCategoryResource;

impl Resource for InheritedRelationCategoryResource {
    type Model = Category;
    type User = User;
    type CreateInput = common::NameInput;
    type UpdateInput = common::NameInput;
    const SLUG: &'static str = "cell-categories";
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
    fn relations() -> Vec<RelationManager<Category, User>> {
        // Inherits CellItemResource::table() without custom `.table(..)` — editable metadata must be stripped.
        vec![
            RelationManager::has_many::<CellItemResource>("items", CellItem::category_id)
                .form(|f| f.field(TextInput::make(CellItem::name).label("Tên món").required()))
                .into(),
        ]
    }
    fn query(_user: &User) -> Builder<Category> {
        Category::query()
    }
    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff" | "viewer")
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
    async fn create(input: common::NameInput) -> laravel::Result<Category> {
        create!(Category { name: input.name }).await
    }
    async fn update(mut record: Category, input: common::NameInput) -> laravel::Result<Category> {
        update!(record { name: input.name }).await?;
        Ok(record)
    }
    async fn delete(record: Category) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn cell_app() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(can_use_panel)
            .resource::<CellItemResource>()
            .resource::<InheritedRelationCategoryResource>()
            .resource::<CellTagResource>()
    });
    configure_with(provider).create()
}

macro_rules! bad_resource {
    ($name:ident, table = |$t:ident| $table_expr:expr, form = |$f:ident| $form_expr:expr) => {
        struct $name;
        impl Resource for $name {
            type Model = CellItem;
            type User = User;
            type CreateInput = NewCellItem;
            type UpdateInput = EditCellItem;
            const SLUG: &'static str = "bad-items";
            const ICON: Icon = Icon::Cube;
            fn label() -> &'static str {
                "mục"
            }
            fn plural_label() -> &'static str {
                "Mục"
            }
            fn table($t: Table<CellItem>) -> Table<CellItem> {
                $table_expr
            }
            fn form($f: Form<CellItem>) -> Form<CellItem> {
                $form_expr
            }
            fn query(_user: &User) -> Builder<CellItem> {
                CellItem::query()
            }
            fn can_view_any(_user: &User) -> bool {
                true
            }
            fn can_view(_user: &User, _record: &CellItem) -> bool {
                true
            }
            fn can_create(_user: &User) -> bool {
                true
            }
            fn can_update(_user: &User, _record: &CellItem) -> bool {
                true
            }
            fn can_delete(_user: &User, _record: &CellItem) -> bool {
                true
            }
            async fn create(input: NewCellItem) -> laravel::Result<CellItem> {
                let items = input.items.clone();
                create!(CellItem {
                    items: items,
                    ..input
                })
                .await
            }
            async fn update(record: CellItem, _input: EditCellItem) -> laravel::Result<CellItem> {
                Ok(record)
            }
            async fn delete(_record: CellItem) -> laravel::Result<()> {
                Ok(())
            }
        }
    };
}

#[test]
fn panel_check_rejects_invalid_editable_columns() {
    bad_resource!(
        BelongsToEditable,
        table = |t| t.column(
            TextColumn::make(CellItem::category_id)
                .belongs_to(Category::name)
                .editable()
        ),
        form = |f| f.field(Select::make(CellItem::category_id).relationship(Category::name))
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<BelongsToEditable>()
        .resource::<CategoryResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("relationship column"), "unexpected error: {err}");

    bad_resource!(
        UrlEditable,
        table = |t| t.column(
            TextColumn::make(CellItem::name)
                .url(|item: &CellItem| Some(format!("/x/{}", item.id)))
                .editable()
        ),
        form = |f| f.field(TextInput::make(CellItem::name))
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<UrlEditable>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("link column"), "unexpected error: {err}");

    bad_resource!(
        PrimaryKeyEditable,
        table = |t| t.column(NumberColumn::make(CellItem::id).editable()),
        form = |f| f.field(NumberInput::make(CellItem::id))
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<PrimaryKeyEditable>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("primary-key column"), "unexpected error: {err}");

    bad_resource!(
        ForeignKeyEditable,
        table = |t| t.column(NumberColumn::make(CellItem::category_id).editable()),
        form = |f| f.field(NumberInput::make(CellItem::category_id))
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<ForeignKeyEditable>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("foreign-key column"), "unexpected error: {err}");

    bad_resource!(
        SensitiveEditable,
        table = |t| t.column(TextColumn::make(CellItem::api_token).editable()),
        form = |f| f.field(TextInput::make(CellItem::api_token))
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<SensitiveEditable>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("sensitive"), "unexpected error: {err}");

    bad_resource!(
        MissingFormFieldEditable,
        table = |t| t.column(TextColumn::make(CellItem::name).editable()),
        form = |f| f.field(MoneyInput::make(CellItem::price))
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<MissingFormFieldEditable>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("no matching field"), "unexpected error: {err}");

    bad_resource!(
        StaticDisabledEditable,
        table = |t| t.column(TextColumn::make(CellItem::name).editable()),
        form = |f| f.field(TextInput::make(CellItem::name).disabled())
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<StaticDisabledEditable>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("disabled"), "unexpected error: {err}");

    bad_resource!(
        KindMismatchEditable,
        table = |t| t.column(TextColumn::make(CellItem::stock).editable()),
        form = |f| f.field(NumberInput::make(CellItem::stock))
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<KindMismatchEditable>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("incompatible"), "unexpected error: {err}");

    // A switch in the table needs a `Toggle` in the form.
    bad_resource!(
        ToggleOverSelectEditable,
        table = |t| t.column(ToggleColumn::make(CellItem::on_sale).editable()),
        form = |f| f.field(Select::make(CellItem::on_sale).options([("true", "Có"), ("false", "Không")]))
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<ToggleOverSelectEditable>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("`on_sale`") && err.contains("incompatible") && err.contains("`select`"),
        "unexpected error: {err}"
    );

    bad_resource!(
        BadBadgeOptionsEditable,
        table = |t| t.column(
            BadgeColumn::make(CellItem::status)
                .option("new", "Mới", Color::Info)
                .editable_options([("bogus", "Lạ")])
        ),
        form = |f| f.field(Select::make(CellItem::status).options([("new", "Mới")]))
    );
    let err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<BadBadgeOptionsEditable>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("bogus"), "unexpected error: {err}");

    // Widget and CustomPage PageTable reject `.editable()`.
    let widget_err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<CellItemResource>()
        .resource::<CategoryResource>()
        .resource::<CellTagResource>()
        .widget(
            TableWidget::<CellItemResource>::latest("recent-items", 5)
                .column(TextColumn::make(CellItem::name).editable()),
        )
        .check()
        .unwrap_err()
        .to_string();
    assert!(widget_err.contains("editable"), "unexpected error: {widget_err}");

    let page_err = Panel::make("admin")
        .access(can_use_panel)
        .resource::<CellItemResource>()
        .resource::<CategoryResource>()
        .resource::<CellTagResource>()
        .custom_page(
            CustomPage::make("ops", "Vận hành").can_access(can_use_panel).table(
                PageTable::<CellItemResource>::make("tbl", "Bảng")
                    .table(|t| t.column(MoneyColumn::make(CellItem::price).editable())),
            ),
        )
        .check()
        .unwrap_err()
        .to_string();
    assert!(page_err.contains("editable"), "unexpected error: {page_err}");

    // Valid panel with inherited RelationManager passes check!
    Panel::make("admin")
        .access(can_use_panel)
        .resource::<CellItemResource>()
        .resource::<InheritedRelationCategoryResource>()
        .resource::<CellTagResource>()
        .check()
        .expect("valid panel passes check");
}

#[laravel::test(app = cell_app)]
async fn schema_and_rows_emit_editable_specs_and_per_row_editable_columns(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let cat = category("Bánh").await;

    let normal = create!(CellItem {
        category_id: cat.id,
        name: "Bánh su",
        branch: "hn",
        price: 45_000,
        stock: 10,
        status: "new",
        on_sale: false,
    })
    .await
    .unwrap();
    let sale_item = create!(CellItem {
        category_id: cat.id,
        name: "Bánh kem dâu",
        branch: "hn",
        price: 390_000,
        stock: 5,
        status: "ship",
        on_sale: true,
        promo_note: Some("Giảm 10%".to_owned()),
    })
    .await
    .unwrap();
    let cancelled = create!(CellItem {
        category_id: cat.id,
        name: "Bánh huỷ",
        branch: "hn",
        price: 50_000,
        stock: 0,
        status: "cancel",
        on_sale: false,
    })
    .await
    .unwrap();
    let trashed = create!(CellItem {
        category_id: cat.id,
        name: "Bánh xoá mềm",
        branch: "hn",
        price: 20_000,
        stock: 1,
        status: "new",
        on_sale: true,
        deleted_at: Some(Timestamp::now()),
    })
    .await
    .unwrap();

    // 1. List `_schema` enriches `editable` from `form()` and passes `$defs/Page`.
    let page = app
        .get("/admin/_schema?page=cell-items")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &page);
    let cols = page["table"]["columns"].as_array().unwrap();
    let price_col = cols.iter().find(|c| c["name"] == "price").unwrap();
    assert_eq!(
        price_col["editable"],
        json!({"kind": "money", "required": true, "min": 0, "max": 50_000_000})
    );
    let status_col = cols.iter().find(|c| c["name"] == "status").unwrap();
    assert_eq!(status_col["editable"]["kind"], json!("select"));
    assert_eq!(status_col["editable"]["options"].as_array().unwrap().len(), 3);
    let on_sale_col = cols.iter().find(|c| c["name"] == "on_sale").unwrap();
    assert_eq!(on_sale_col["editable"], json!({"kind": "toggle"}));

    // 2. Inherited `RelationManager` strips `editable` from its columns and omits `editable_columns` on `_relations/.../_rows`.
    let cat_view = app
        .get(format!("/admin/_schema?page=cell-categories/{}", cat.id))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &cat_view);
    for rel_col in cat_view["relations"][0]["table"]["columns"].as_array().unwrap() {
        assert!(
            rel_col.get("editable").is_none(),
            "relation column must strip editable: {rel_col}"
        );
    }
    let rel_rows = app
        .get(format!("/admin/_relations/cell-categories/{}/items/_rows", cat.id))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Rows", &rel_rows);
    for r in rel_rows["data"].as_array().unwrap() {
        assert!(r["_can"].get("editable_columns").is_none());
    }

    // 3. `_rows` computes `editable_columns` per row for admin, and omits it for trashed rows and `viewer`.
    let rows = app
        .get("/admin/_rows/cell-items?trashed=with")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Rows", &rows);
    let by_key = |id: u64| -> Value {
        let wanted = id.to_string();
        rows["data"]
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["_key"] == wanted)
            .unwrap()
            .clone()
    };
    assert_eq!(
        by_key(normal.id)["_can"]["editable_columns"],
        json!(["name", "branch", "price", "stock", "status", "on_sale"])
    );
    assert_eq!(
        by_key(sale_item.id)["_can"]["editable_columns"],
        json!(["name", "branch", "price", "stock", "status", "promo_note", "on_sale"])
    );
    assert_eq!(
        by_key(cancelled.id)["_can"]["editable_columns"],
        json!(["name", "branch", "stock", "status"])
    );
    assert!(by_key(trashed.id)["_can"].get("editable_columns").is_none());

    let viewer_rows = app
        .get("/admin/_rows/cell-items")
        .acting_as(&viewer)
        .await
        .assert_ok()
        .json();
    assert_schema("Rows", &viewer_rows);
    for r in viewer_rows["data"].as_array().unwrap() {
        assert!(r["_can"].get("editable_columns").is_none());
    }
}

#[laravel::test(app = cell_app)]
async fn cell_patch_enforces_security_order_csrf_and_validation(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let customer = user("customer").await;
    let cat = category("Bánh").await;

    let admin_item = create!(CellItem {
        category_id: cat.id,
        name: "Bánh của admin",
        branch: "hn",
        price: 100_000,
        stock: 10,
        status: "new",
        on_sale: false,
    })
    .await
    .unwrap();
    let paid_staff_item = create!(CellItem {
        category_id: cat.id,
        name: "Bánh đã thanh toán",
        branch: "hn",
        price: 120_000,
        stock: 8,
        status: "paid",
        on_sale: false,
        owner_id: Some(staff.id),
    })
    .await
    .unwrap();
    let cancelled_item = create!(CellItem {
        category_id: cat.id,
        name: "Bánh đã huỷ",
        branch: "hn",
        price: 90_000,
        stock: 4,
        status: "cancel",
        on_sale: false,
    })
    .await
    .unwrap();
    let trashed_item = create!(CellItem {
        category_id: cat.id,
        name: "Bánh trong thùng rác",
        branch: "hn",
        price: 80_000,
        stock: 2,
        status: "new",
        on_sale: false,
        deleted_at: Some(Timestamp::now()),
    })
    .await
    .unwrap();

    let cell_url = |id: u64| format!("/admin/_records/cell-items/{id}/_cell");

    // 401 unauthenticated.
    app.patch(cell_url(admin_item.id))
        .header("accept", "application/json")
        .json(json!({"column": "price", "value": 150_000}))
        .await
        .assert_status(401);

    // 403 CSRF token mismatch on cross-site write without token.
    app.patch(cell_url(admin_item.id))
        .header("sec-fetch-site", "cross-site")
        .header("accept", "application/json")
        .acting_as(&admin)
        .json(json!({"column": "price", "value": 150_000}))
        .await
        .assert_status(403)
        .assert_header("x-csrf-error", "token-mismatch");

    // 403 no panel access.
    app.patch(cell_url(admin_item.id))
        .acting_as(&customer)
        .json(json!({"column": "price", "value": 150_000}))
        .await
        .assert_status(403);

    // 404 unknown resource.
    app.patch("/admin/_records/unknown-res/1/_cell")
        .acting_as(&admin)
        .json(json!({"column": "price", "value": 150_000}))
        .await
        .assert_status(404);

    // 404 out of `query(user)` for staff.
    app.patch(cell_url(admin_item.id))
        .acting_as(&staff)
        .json(json!({"column": "price", "value": -999}))
        .await
        .assert_status(404);

    // 404 soft-deleted record in trash (even for admin).
    app.patch(cell_url(trashed_item.id))
        .acting_as(&admin)
        .json(json!({"column": "price", "value": 150_000}))
        .await
        .assert_status(404);

    // 403 for the whole form too, on its own and among the children of a parent: restore the record first.
    for url in [
        format!("/admin/_records/cell-items/{}", trashed_item.id),
        format!(
            "/admin/_relations/cell-categories/{}/items/_records/{}",
            cat.id, trashed_item.id
        ),
    ] {
        app.patch(&url)
            .acting_as(&admin)
            .json(json!({
                "category_id": cat.id, "name": "Sửa trong thùng rác", "branch": "hn", "price": 1,
                "stock": 1, "status": "new", "on_sale": false
            }))
            .await
            .assert_status(403);
    }
    assert_eq!(
        CellItem::find(trashed_item.id).await.unwrap().unwrap().name,
        "Bánh trong thùng rác"
    );

    // 403 wins over 422 AND over 400 non-object JSON when `can_update` is false!
    app.patch(cell_url(admin_item.id))
        .acting_as(&viewer)
        .json(json!({"column": "price", "value": -999}))
        .await
        .assert_status(403);
    app.patch(cell_url(admin_item.id))
        .acting_as(&viewer)
        .json(json!([1, 2, 3]))
        .await
        .assert_status(403);
    app.patch(cell_url(paid_staff_item.id))
        .acting_as(&staff)
        .json(json!({"column": "price", "value": -999}))
        .await
        .assert_status(403);

    // 400 malformed JSON or non-object JSON when authorized (`can_update` is true).
    app.patch(cell_url(admin_item.id))
        .acting_as(&admin)
        .header("content-type", "application/json")
        .body("{malformed-json")
        .await
        .assert_status(400);
    app.patch(cell_url(admin_item.id))
        .acting_as(&admin)
        .json(json!([1, 2, 3]))
        .await
        .assert_status(400);

    // 422 on non-editable column, unknown column, or unknown extra property.
    for bad_body in [
        json!({"column": "category_id", "value": 1}),
        json!({"column": "api_token", "value": "x"}),
        json!({"column": "unknown_col", "value": "x"}),
        json!({"column": "price", "value": 100, "extra": 1}),
    ] {
        let res = app
            .patch(cell_url(admin_item.id))
            .acting_as(&admin)
            .json(bad_body)
            .await;
        res.assert_status(422);
        let err_json = res.json();
        assert_schema("ValidationError", &err_json);
        assert!(err_json["errors"].get("column").is_some());
    }

    // 422 when target field is locked by `disabled_when` (`status == "cancel"` locks `price`).
    let locked_res = app
        .patch(cell_url(cancelled_item.id))
        .acting_as(&admin)
        .json(json!({"column": "price", "value": 120_000}))
        .await;
    locked_res.assert_status(422);
    assert!(locked_res.json()["errors"].get("price").is_some());

    // 422 when target field is hidden by `visible_when` (`on_sale == false` hides `promo_note`).
    let hidden_res = app
        .patch(cell_url(admin_item.id))
        .acting_as(&admin)
        .json(json!({"column": "promo_note", "value": "Lách luật"}))
        .await;
    hidden_res.assert_status(422);
    assert!(hidden_res.json()["errors"].get("promo_note").is_some());

    // 422 on form field rule (`NumberInput::min(0)` on `stock`, `MoneyInput::min(0)` on `price`,
    // `BadgeColumn::editable_options` subset on `status`, and `EditCellItem` `min_length(3)` on `name`).
    for (col, bad_val) in [
        ("stock", json!(-5)),
        ("price", json!(-1_000)),
        ("status", json!("cancel")),
        ("name", json!("AB")),
    ] {
        let res = app
            .patch(cell_url(admin_item.id))
            .acting_as(&admin)
            .json(json!({"column": col, "value": bad_val}))
            .await;
        res.assert_status(422);
        let body = res.json();
        assert_schema("ValidationError", &body);
        assert!(body["errors"].get(col).is_some(), "missing errors.{col} in {body}");
    }
}

#[laravel::test(app = cell_app)]
async fn cell_patch_updates_single_column_rolls_back_out_of_scope_and_preserves_joins_and_repeater(app: Application) {
    let staff = user("staff").await;
    let cat = category("Bánh ngọt").await;
    let tag_a = create!(CellTag { name: "Mới" }).await.unwrap();
    let tag_b = create!(CellTag { name: "Bán chạy" }).await.unwrap();

    let item = create!(CellItem {
        category_id: cat.id,
        name: "Bánh tiramisu",
        branch: "hn",
        price: 320_000,
        stock: 15,
        status: "new",
        on_sale: true,
        promo_note: Some("KM mở bán".to_owned()),
        items: Some(json!([{"label": "Size 20cm"}])),
        owner_id: Some(staff.id),
    })
    .await
    .unwrap();
    item.tags().attach(vec![tag_a.id, tag_b.id]).await.unwrap();

    let url = format!("/admin/_records/cell-items/{}/_cell", item.id);

    // Valid inline edits of money, number, select, text, and clearing an optional text field with `""`.
    for (col, val) in [
        ("price", json!(350_000)),
        ("stock", json!(22)),
        ("status", json!("ship")),
        ("name", json!("Bánh tiramisu hộp thiếc")),
        ("promo_note", json!("")),
    ] {
        let res = app
            .patch(&url)
            .acting_as(&staff)
            .json(json!({"column": col, "value": val}))
            .await;
        res.assert_ok();
        let saved = res.json();
        assert_schema("Saved", &saved);
        assert_eq!(saved["key"], item.id.to_string());
    }

    let reloaded = CellItem::query().find(item.id).await.unwrap().unwrap();
    assert_eq!(reloaded.price, 350_000);
    assert_eq!(reloaded.stock, 22);
    assert_eq!(reloaded.status, "ship");
    assert_eq!(reloaded.name, "Bánh tiramisu hộp thiếc");
    assert_eq!(reloaded.promo_note, None);
    assert_eq!(reloaded.items, Some(json!([{"label": "Size 20cm"}])));
    let mut kept_tags: Vec<u64> = reloaded
        .tags()
        .query()
        .get()
        .await
        .unwrap()
        .into_iter()
        .map(|t| t.id)
        .collect();
    kept_tags.sort_unstable();
    assert_eq!(kept_tags, vec![tag_a.id, tag_b.id]);

    // Updating `branch` to `"hcm"` moves the record outside `CellItemResource::query(staff)` -> 403 + rollback!
    app.patch(&url)
        .acting_as(&staff)
        .json(json!({"column": "branch", "value": "hcm"}))
        .await
        .assert_status(403);

    let after_rollback = CellItem::query().find(item.id).await.unwrap().unwrap();
    assert_eq!(after_rollback.branch, "hn");
}

#[laravel::test(app = cell_app)]
async fn a_switch_in_the_table_turns_on_and_off_and_keeps_the_rules_of_the_form(app: Application) {
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let cat = category("Bánh").await;
    let make = async |status: &str, owner: Option<u64>| {
        create!(CellItem {
            category_id: cat.id,
            name: "Bánh su",
            branch: "hn",
            price: 45_000,
            stock: 10,
            status: status,
            on_sale: false,
            owner_id: owner,
        })
        .await
        .unwrap()
    };
    let mine = make("new", Some(staff.id)).await;
    let paid = make("paid", Some(staff.id)).await;
    let cancelled = make("cancel", Some(staff.id)).await;
    let theirs = make("new", None).await;
    let press = async |user: &User, id: u64, value: Value| {
        app.patch(format!("/admin/_records/cell-items/{id}/_cell"))
            .acting_as(user)
            .json(json!({"column": "on_sale", "value": value}))
            .await
    };
    let on_sale = async |id: u64| CellItem::query().find(id).await.unwrap().unwrap().on_sale;

    for on in [true, true, false] {
        let saved = press(&staff, mine.id, json!(on)).await;
        saved.assert_ok();
        assert_schema("Saved", &saved.json());
        assert_eq!(on_sale(mine.id).await, on);
    }

    // Only true and false are values of a switch.
    for value in [json!(null), json!("true"), json!(1)] {
        let refused = press(&staff, mine.id, value.clone()).await;
        refused.assert_status(422);
        assert_schema("ValidationError", &refused.json());
        assert_eq!(
            refused.json()["errors"]["on_sale"],
            json!(["Giá trị phải là đúng hoặc sai."]),
            "{value}"
        );
    }

    // Not allowed: by the policy (403), outside the scope (404), and locked by the form on this record (422).
    press(&viewer, mine.id, json!(true)).await.assert_status(403);
    press(&staff, paid.id, json!(true)).await.assert_status(403);
    press(&staff, theirs.id, json!(true)).await.assert_status(404);
    let locked = press(&staff, cancelled.id, json!(true)).await;
    locked.assert_status(422);
    assert!(locked.json()["errors"].get("on_sale").is_some());
    for id in [mine.id, paid.id, theirs.id, cancelled.id] {
        assert!(!on_sale(id).await, "record {id} did not change");
    }
}
