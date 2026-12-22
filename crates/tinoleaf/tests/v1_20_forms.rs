//! Schema v1.20 Phase 11 form upgrades: `Resource::CREATE_ANOTHER`, `Form::{unsaved_warning,floating_save_bar}`,
//! `keep_on_create_another` across all 14 non-upload fields, `character_count`, `constraints_hint`,
//! `Radio::buttons()` (`ChoiceWithDescription.{icon,color}`), `Panel::check` guards, and `POST /_records` validation.

mod common;

use std::fs;
use std::path::PathBuf;

use laravel::db::{Builder, Json};
use laravel::model::{create, model, update};
use laravel::testing::prelude::*;
use laravel::time::{Timestamp, civil::Date};
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{
    Category, CategoryResource, Product, TestRenderer, User, assert_schema, can_use_panel, category, configure_with,
    product, user,
};

fn fixture(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(format!("../../schema/v1/fixtures/{name}.json"));
    serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap()
}

#[model]
pub struct CatalogItem {
    pub id: u64,
    pub name: String,
    pub sku: String,
    pub category_id: u64,
    pub display_mode: String,
    pub description: Option<String>,
    pub photos: Option<Json<Vec<String>>>,
    pub price: i64,
    pub stock: i32,
    pub visible: bool,
    pub available_on: Option<Date>,
    pub published_at: Option<Timestamp>,
    pub tags: Option<Json<Vec<String>>>,
    pub channels: Option<Json<Vec<String>>>,
    pub allergens: Option<Json<Vec<String>>>,
    pub specs: Option<Value>,
    pub groups: Option<Value>,
    pub internal_note: Option<String>,
    pub api_key: Option<String>,
    pub password: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct CreateButtonProduct {
    #[validate(required, max_length(120))]
    pub name: String,
    /// Stored in `sku` column; intentionally omits `one_of` here to verify Tinoleaf's intrinsic Radio check.
    #[validate(required)]
    pub sku: String,
    #[validate(required, exists(Category::id))]
    pub category_id: u64,
    #[validate(min_value(0))]
    pub price: i64,
    #[serde(default)]
    pub visible: bool,
}

#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct UpdateButtonProduct {
    #[validate(required, max_length(120))]
    pub name: Sometimes<String>,
    #[validate(required)]
    pub sku: Sometimes<String>,
    #[validate(required, exists(Category::id))]
    pub category_id: Sometimes<u64>,
    #[validate(min_value(0))]
    pub price: Sometimes<i64>,
    pub visible: Sometimes<bool>,
}

struct CreateAnotherProductResource;

impl Resource for CreateAnotherProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = CreateButtonProduct;
    type UpdateInput = UpdateButtonProduct;

    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;
    const CREATE_ANOTHER: bool = true;

    fn label() -> &'static str {
        "sản phẩm"
    }

    fn plural_label() -> &'static str {
        "Sản phẩm"
    }

    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(TextColumn::make(Product::name).label("Tên sản phẩm"))
            .column(
                BadgeColumn::make(Product::sku)
                    .label("Kiểu hiển thị")
                    .editable()
                    .option("featured", "Nổi bật", Color::Warning)
                    .option("standard", "Thông thường", Color::Neutral)
                    .option("hidden", "Ẩn khỏi cửa hàng", Color::Danger),
            )
            .action(EditAction)
    }

    fn form(form: Form<Product>) -> Form<Product> {
        form.columns(2).unsaved_warning(false).floating_save_bar(false).section(
            Section::make("Thông tin sản phẩm")
                .field(
                    TextInput::make(Product::name)
                        .label("Tên sản phẩm")
                        .required()
                        .max_length(120)
                        .character_count(false),
                )
                .field(
                    Select::make(Product::category_id)
                        .label("Danh mục")
                        .relationship(Category::name)
                        .searchable()
                        .required()
                        .keep_on_create_another(),
                )
                .field(
                    Radio::make(Product::sku)
                        .label("Kiểu hiển thị")
                        .required()
                        .default("featured")
                        .buttons()
                        .keep_on_create_another()
                        .choice_options([
                            ChoiceWithDescription::new("featured", "Nổi bật")
                                .description("Ưu tiên đầu danh sách")
                                .icon(Icon::Crown)
                                .color(Color::Warning),
                            ChoiceWithDescription::new("standard", "Thông thường")
                                .icon(Icon::Cube)
                                .color(Color::Neutral),
                            ChoiceWithDescription::new("hidden", "Ẩn khỏi cửa hàng")
                                .icon(Icon::Lock)
                                .color(Color::Danger),
                        ]),
                )
                .field(MoneyInput::make(Product::price).label("Giá").keep_on_create_another())
                .field(Toggle::make(Product::visible).label("Hiện").default(true)),
        )
    }

    fn query(_user: &User) -> Builder<Product> {
        Product::query()
    }

    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }

    fn can_view(_user: &User, _record: &Product) -> bool {
        true
    }

    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_update(user: &User, _record: &Product) -> bool {
        user.role == "admin"
    }

    fn can_delete(user: &User, _record: &Product) -> bool {
        user.role == "admin"
    }

    async fn create(input: CreateButtonProduct) -> laravel::Result<Product> {
        create!(Product { ..input }).await
    }

    async fn update(mut record: Product, input: UpdateButtonProduct) -> laravel::Result<Product> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: Product) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

#[model(table = "v18_entries")]
pub struct RepeaterRadioEntry {
    pub id: u64,
    pub group_id: u64,
    pub name: String,
    #[default]
    pub kind: String,
    pub items: Option<Value>,
    #[default]
    pub position: i32,
    #[default]
    pub locked: bool,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = RepeaterRadioEntry)]
#[validate(authenticated)]
pub struct CreateRepeaterRadioEntry {
    #[validate(required, max_length(40))]
    pub name: String,
    #[validate(required)]
    pub kind: String,
    #[serde(default)]
    pub items: Option<Value>,
}

#[laravel::input(fills = RepeaterRadioEntry)]
#[validate(authenticated)]
pub struct UpdateRepeaterRadioEntry {
    #[validate(required, max_length(40))]
    pub name: Sometimes<String>,
    #[validate(required)]
    pub kind: Sometimes<String>,
    pub items: Sometimes<Option<Value>>,
}

struct RepeaterRadioEntryResource;

impl Resource for RepeaterRadioEntryResource {
    type Model = RepeaterRadioEntry;
    type User = User;
    type CreateInput = CreateRepeaterRadioEntry;
    type UpdateInput = UpdateRepeaterRadioEntry;

    const SLUG: &'static str = "entries";
    const ICON: Icon = Icon::List;

    fn label() -> &'static str {
        "mục"
    }

    fn plural_label() -> &'static str {
        "Mục"
    }

    fn table(table: Table<RepeaterRadioEntry>) -> Table<RepeaterRadioEntry> {
        table.column(TextColumn::make(RepeaterRadioEntry::name).label("Tên"))
    }

    fn form(form: Form<RepeaterRadioEntry>) -> Form<RepeaterRadioEntry> {
        form.field(
            TextInput::make(RepeaterRadioEntry::name)
                .label("Tên mục")
                .required()
                .max_length(40),
        )
        .field(
            Radio::make(RepeaterRadioEntry::kind)
                .label("Loại mục")
                .required()
                .buttons()
                .option_button("single", "Một lựa chọn", Icon::Cube, Color::Info)
                .option_button("multi", "Nhiều lựa chọn", Icon::List, Color::Warning),
        )
        .field(
            Repeater::make(RepeaterRadioEntry::items)
                .label("Danh sách con")
                .field(TextInput::make_untyped("label").label("Nhãn").required().max_length(40))
                .field(
                    Radio::make_untyped("display")
                        .label("Kiểu hiển thị")
                        .required()
                        .buttons()
                        .option_button("buttons", "Nút chọn", Icon::Blocks, Color::Info)
                        .option_button("swatch", "Ô màu", Icon::Tag, Color::Warning),
                ),
        )
    }

    fn query(_user: &User) -> Builder<RepeaterRadioEntry> {
        RepeaterRadioEntry::query()
    }

    fn can_view_any(_user: &User) -> bool {
        true
    }

    fn can_view(_user: &User, _record: &RepeaterRadioEntry) -> bool {
        true
    }

    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_update(user: &User, _record: &RepeaterRadioEntry) -> bool {
        user.role == "admin"
    }

    fn can_delete(user: &User, _record: &RepeaterRadioEntry) -> bool {
        user.role == "admin"
    }

    async fn create(input: CreateRepeaterRadioEntry) -> laravel::Result<RepeaterRadioEntry> {
        create!(RepeaterRadioEntry { group_id: 1, ..input }).await
    }

    async fn update(
        mut record: RepeaterRadioEntry,
        input: UpdateRepeaterRadioEntry,
    ) -> laravel::Result<RepeaterRadioEntry> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: RepeaterRadioEntry) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn app_with_v1_20_forms() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new()
        .panel(|| {
            Panel::make("admin")
                .path("/admin")
                .brand("Shop")
                .locale(Locale::Vi)
                .access(can_use_panel)
                .resource::<CreateAnotherProductResource>()
                .resource::<RepeaterRadioEntryResource>()
                .resource::<CategoryResource>()
                .custom_page(
                    CustomPage::make("settings", "Cài đặt")
                        .icon(Icon::Gear)
                        .can_access(can_use_panel)
                        .form(
                            PageForm::<NoInput, User>::make("general", "Cài đặt chung")
                                .form(|f| f.field(TextInput::make_untyped("site_name").label("Tên trang"))),
                        ),
                )
        })
        .panel(|| {
            Panel::make("legacy")
                .path("/legacy")
                .brand("Legacy")
                .locale(Locale::Vi)
                .access(can_use_panel)
                .resource::<common::ProductResource>()
                .resource::<CategoryResource>()
        });
    configure_with(provider).create()
}

#[test]
fn default_builders_preserve_0_3_2_json_and_fixture_builder_matches_v1_20() {
    // 1. Default builders emit zero v1.20 const-true flags (even when explicitly passed `true`).
    let default_form = Form::<CatalogItem>::new()
        .unsaved_warning(true)
        .floating_save_bar(true)
        .field(
            TextInput::make(CatalogItem::name)
                .label("Tên")
                .max_length(120)
                .character_count(true),
        )
        .field(
            Textarea::make(CatalogItem::description)
                .label("Mô tả")
                .max_length(500)
                .character_count(true),
        )
        .field(
            FileUpload::make(CatalogItem::photos)
                .label("Ảnh")
                .image()
                .multiple()
                .constraints_hint(true),
        )
        .field(
            Radio::make(CatalogItem::display_mode)
                .label("Kiểu")
                .option("standard", "Thông thường"),
        )
        .schema();
    let default_json = serde_json::to_value(&default_form).unwrap();
    let serialized = serde_json::to_string(&default_json).unwrap();
    for absent_key in [
        "create_another",
        "no_unsaved_warning",
        "no_floating_save_bar",
        "no_character_count",
        "no_constraints_hint",
        "keep_on_create_another",
        "buttons",
    ] {
        assert!(
            !serialized.contains(absent_key),
            "default 0.3.2 form JSON must not contain `{absent_key}`: {serialized}"
        );
    }

    // 2. Fixture `form.v1-20.json` matches builders (plus `create_another = true` stamped by create page).
    let mut built_v120 = Form::<CatalogItem>::new()
        .columns(2)
        .unsaved_warning(false)
        .floating_save_bar(false)
        .section(
            Section::make("Thông tin sản phẩm")
                .field(
                    TextInput::make(CatalogItem::name)
                        .label("Tên sản phẩm")
                        .required()
                        .max_length(120)
                        .character_count(false),
                )
                .field(
                    Select::make(CatalogItem::category_id)
                        .label("Danh mục")
                        .relationship(Category::name)
                        .searchable()
                        .required()
                        .keep_on_create_another(),
                )
                .field(
                    Radio::make(CatalogItem::display_mode)
                        .label("Kiểu hiển thị")
                        .required()
                        .default("featured")
                        .buttons()
                        .keep_on_create_another()
                        .choice_options([
                            ChoiceWithDescription::new("featured", "Nổi bật")
                                .description("Ưu tiên đầu danh sách")
                                .icon(Icon::Crown)
                                .color(Color::Warning),
                            ChoiceWithDescription::new("standard", "Thông thường")
                                .icon(Icon::Cube)
                                .color(Color::Neutral),
                            ChoiceWithDescription::new("hidden", "Ẩn khỏi cửa hàng")
                                .icon(Icon::Lock)
                                .color(Color::Danger),
                        ]),
                )
                .field(
                    Textarea::make(CatalogItem::description)
                        .label("Mô tả")
                        .column_span_full()
                        .max_length(500)
                        .rows(4)
                        .character_count(false)
                        .keep_on_create_another(),
                )
                .field(
                    FileUpload::make(CatalogItem::photos)
                        .label("Ảnh sản phẩm")
                        .column_span_full()
                        .image()
                        .multiple()
                        .max_files(5)
                        .max_kb(5120)
                        .accepted_types(["image/jpeg", "image/png", "image/webp"])
                        .constraints_hint(false),
                ),
        )
        .schema();
    built_v120.create_another = true;
    assert_eq!(serde_json::to_value(&built_v120).unwrap(), fixture("form.v1-20"));

    // 3. All 14 non-upload field builders expose `.keep_on_create_another()`.
    let all_14 = Form::<CatalogItem>::new()
        .field(TextInput::make(CatalogItem::name).keep_on_create_another())
        .field(Textarea::make(CatalogItem::description).keep_on_create_another())
        .field(
            Select::make(CatalogItem::category_id)
                .options([("1", "A")])
                .keep_on_create_another(),
        )
        .field(Toggle::make(CatalogItem::visible).keep_on_create_another())
        .field(NumberInput::make(CatalogItem::stock).keep_on_create_another())
        .field(MoneyInput::make(CatalogItem::price).keep_on_create_another())
        .field(DatePicker::make(CatalogItem::available_on).keep_on_create_another())
        .field(DateTimePicker::make(CatalogItem::published_at).keep_on_create_another())
        .field(
            MultiSelect::make(CatalogItem::allergens)
                .options([("milk", "Sữa")])
                .keep_on_create_another(),
        )
        .field(
            CheckboxList::make(CatalogItem::channels)
                .options([("web", "Web")])
                .keep_on_create_another(),
        )
        .field(
            Radio::make(CatalogItem::display_mode)
                .option_button("standard", "Chuẩn", Icon::Cube, Color::Neutral)
                .buttons()
                .keep_on_create_another(),
        )
        .field(TagsInput::make(CatalogItem::tags).keep_on_create_another())
        .field(JsonInput::make(CatalogItem::specs).keep_on_create_another())
        .field(
            Repeater::make(CatalogItem::groups)
                .field(TextInput::make_untyped("title"))
                .keep_on_create_another(),
        )
        .schema();
    let fields = &all_14.sections[0].fields;
    assert_eq!(fields.len(), 14);
    assert!(fields.iter().all(|f| f.keep_on_create_another));
}

#[test]
fn panel_check_rejects_invalid_radio_buttons_and_sensitive_keep_on_create_another() {
    macro_rules! bad_resource {
        ($name:ident, $form_body:expr) => {
            struct $name;
            impl Resource for $name {
                type Model = CatalogItem;
                type User = User;
                type CreateInput = common::NameInput;
                type UpdateInput = common::NameInput;
                const SLUG: &'static str = "items";
                const ICON: Icon = Icon::Cube;
                fn label() -> &'static str {
                    "mục"
                }
                fn plural_label() -> &'static str {
                    "Mục"
                }
                fn table(t: Table<CatalogItem>) -> Table<CatalogItem> {
                    t.column(TextColumn::make(CatalogItem::name))
                }
                fn form(form: Form<CatalogItem>) -> Form<CatalogItem> {
                    ($form_body)(form)
                }
                fn query(_: &User) -> Builder<CatalogItem> {
                    CatalogItem::query()
                }
                fn can_view_any(_: &User) -> bool {
                    true
                }
                fn can_view(_: &User, _: &CatalogItem) -> bool {
                    true
                }
                fn can_create(_: &User) -> bool {
                    true
                }
                fn can_update(_: &User, _: &CatalogItem) -> bool {
                    true
                }
                fn can_delete(_: &User, _: &CatalogItem) -> bool {
                    true
                }
                async fn create(_: common::NameInput) -> laravel::Result<CatalogItem> {
                    Err(laravel::abort_with(501, "unused"))
                }
                async fn update(_: CatalogItem, _: common::NameInput) -> laravel::Result<CatalogItem> {
                    Err(laravel::abort_with(501, "unused"))
                }
                async fn delete(_: CatalogItem) -> laravel::Result<()> {
                    Ok(())
                }
            }
        };
    }

    bad_resource!(BothCardsAndButtons, |form: Form<CatalogItem>| {
        form.field(
            Radio::make(CatalogItem::display_mode)
                .option("a", "A")
                .cards()
                .buttons(),
        )
    });
    let err = Panel::<User>::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<BothCardsAndButtons>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("Radio `display_mode` cannot enable both cards() and buttons()"),
        "got: {err}"
    );

    bad_resource!(SevenButtonOptions, |form: Form<CatalogItem>| {
        form.field(Radio::make(CatalogItem::display_mode).buttons().options([
            ("o1", "1"),
            ("o2", "2"),
            ("o3", "3"),
            ("o4", "4"),
            ("o5", "5"),
            ("o6", "6"),
            ("o7", "7"),
        ]))
    });
    let err = Panel::<User>::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<SevenButtonOptions>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("Radio `display_mode` with buttons() supports 1 to 6 options (got 7)"),
        "got: {err}"
    );

    bad_resource!(ZeroButtonOptions, |form: Form<CatalogItem>| {
        form.field(Radio::make(CatalogItem::display_mode).buttons())
    });
    let err = Panel::<User>::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<ZeroButtonOptions>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("Radio `display_mode` with buttons() supports 1 to 6 options (got 0)"),
        "got: {err}"
    );

    bad_resource!(SensitivePasswordKeep, |form: Form<CatalogItem>| {
        form.field(TextInput::make(CatalogItem::password).keep_on_create_another())
    });
    let err = Panel::<User>::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<SensitivePasswordKeep>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("Field `password` cannot use keep_on_create_another()"),
        "got: {err}"
    );

    bad_resource!(SensitiveApiKeyKeep, |form: Form<CatalogItem>| {
        form.field(TextInput::make(CatalogItem::api_key).keep_on_create_another())
    });
    let err = Panel::<User>::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<SensitiveApiKeyKeep>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("Field `api_key` cannot use keep_on_create_another()"),
        "got: {err}"
    );

    // Custom page standalone form also rejects sensitive `keep_on_create_another`.
    for sensitive_name in ["password_confirmation", "token", "secret", "recovery_code"] {
        let page = CustomPage::make("cfg", "Cấu hình").can_access(can_use_panel).form(
            PageForm::<NoInput, User>::make("main", "Chính")
                .form(move |f| f.field(TextInput::make_untyped(sensitive_name).keep_on_create_another())),
        );
        let err = Panel::<User>::make("admin")
            .path("/admin")
            .access(can_use_panel)
            .custom_page(page)
            .check()
            .unwrap_err()
            .to_string();
        assert!(
            err.contains(&format!("Field `{sensitive_name}` cannot use keep_on_create_another()")),
            "expected rejection for `{sensitive_name}`, got: {err}"
        );
    }
}

#[laravel::test(app = app_with_v1_20_forms)]
async fn create_another_schema_scoping_editable_badge_and_radio_buttons_validation(
    app: Application,
) -> laravel::Result<()> {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    let existing = product("Bánh dâu", "featured", &cakes, Some(&admin), true).await;

    // 1. Create page emits `create_another: true` when `CREATE_ANOTHER = true` and `can_create(admin)` holds.
    let create_page = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
    create_page.assert_ok();
    let create_json = create_page.json();
    assert_schema("Page", &create_json);
    assert_eq!(create_json["form"]["create_another"], json!(true));
    assert_eq!(create_json["form"]["no_unsaved_warning"], json!(true));
    assert_eq!(create_json["form"]["no_floating_save_bar"], json!(true));

    // Viewer (`can_create == false`) receives 403 on create schema.
    app.get("/admin/_schema?page=products/create")
        .acting_as(&viewer)
        .await
        .assert_status(403);

    // 2. Edit page and CustomPage form block NEVER emit `create_another`.
    let edit_page = app
        .get(format!("/admin/_schema?page=products/{}/edit", existing.id))
        .acting_as(&admin)
        .await;
    edit_page.assert_ok();
    let edit_json = edit_page.json();
    assert_schema("Page", &edit_json);
    assert!(edit_json["form"].get("create_another").is_none());

    let custom_page = app.get("/admin/_schema?page=settings").acting_as(&admin).await;
    custom_page.assert_ok();
    let custom_json = custom_page.json();
    assert_schema("Page", &custom_json);
    assert!(custom_json["blocks"][0]["form"].get("create_another").is_none());

    // Legacy resource (`CREATE_ANOTHER = false`) omits `create_another` on its create page.
    let legacy_create = app.get("/legacy/_schema?page=products/create").acting_as(&admin).await;
    legacy_create.assert_ok();
    assert!(legacy_create.json()["form"].get("create_another").is_none());

    // 3. `BadgeColumn::editable()` paired with `Radio::buttons()` resolves `EditableCellKind::Select`.
    let list_page = app.get("/admin/_schema?page=products").acting_as(&admin).await;
    list_page.assert_ok();
    let list_json = list_page.json();
    assert_schema("Page", &list_json);
    let badge_col = list_json["table"]["columns"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["name"] == "sku")
        .expect("editable badge column");
    assert_eq!(
        badge_col["editable"],
        json!({
            "kind": "select",
            "required": true,
            "options": [
                { "value": "featured", "label": "Nổi bật" },
                { "value": "standard", "label": "Thông thường" },
                { "value": "hidden", "label": "Ẩn khỏi cửa hàng" },
            ],
        })
    );

    // 4. `POST /_records/products` with `Radio::buttons()`:
    //    - Valid choice -> 201 (and sequential create-another keeping `category_id` creates 2 records)
    //    - Unknown choice string -> 422
    //    - Boolean `true` -> 422
    let first = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "Bánh tiramisu 1",
            "sku": "standard",
            "category_id": cakes.id,
            "price": 120_000,
            "visible": true,
        }))
        .await;
    first.assert_status(201);

    let second = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "Bánh tiramisu 2",
            "sku": "hidden",
            "category_id": cakes.id,
            "price": 120_000,
            "visible": true,
        }))
        .await;
    second.assert_status(201);
    assert_ne!(first.json()["key"], second.json()["key"]);

    let bad_str = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "Bánh lỗi lựa chọn",
            "sku": "unknown_choice",
            "category_id": cakes.id,
            "price": 120_000,
        }))
        .await;
    bad_str.assert_status(422);
    assert!(bad_str.json()["errors"]["sku"].is_array());

    let bad_bool = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "Bánh lỗi boolean",
            "sku": true,
            "category_id": cakes.id,
            "price": 120_000,
        }))
        .await;
    bad_bool.assert_status(422);
    assert!(bad_bool.json()["errors"]["sku"].is_array());

    // 5. Multi-error merging on Create & Update: invalid sibling field + invalid top-level Radio::buttons()
    //    AND invalid sibling field + invalid Radio::buttons() inside a Repeater must all return in one 422.
    let create_both_str = app
        .post("/admin/_records/entries")
        .acting_as(&admin)
        .json(json!({
            "name": "",
            "kind": "not_an_option",
        }))
        .await;
    create_both_str.assert_status(422);
    assert!(
        create_both_str.json()["errors"]["name"].is_array(),
        "got: {}",
        create_both_str.json()
    );
    assert!(
        create_both_str.json()["errors"]["kind"].is_array(),
        "got: {}",
        create_both_str.json()
    );

    let create_both_bool = app
        .post("/admin/_records/entries")
        .acting_as(&admin)
        .json(json!({
            "name": "",
            "kind": true,
        }))
        .await;
    create_both_bool.assert_status(422);
    assert!(
        create_both_bool.json()["errors"]["name"].is_array(),
        "got: {}",
        create_both_bool.json()
    );
    assert!(
        create_both_bool.json()["errors"]["kind"].is_array(),
        "got: {}",
        create_both_bool.json()
    );

    let create_rep_merged = app
        .post("/admin/_records/entries")
        .acting_as(&admin)
        .json(json!({
            "name": "",
            "kind": "single",
            "items": [{ "label": "", "display": "bogus_display" }],
        }))
        .await;
    create_rep_merged.assert_status(422);
    assert!(
        create_rep_merged.json()["errors"]["name"].is_array(),
        "got: {}",
        create_rep_merged.json()
    );
    assert!(
        create_rep_merged.json()["errors"]["items.0.label"].is_array(),
        "got: {}",
        create_rep_merged.json()
    );
    assert!(
        create_rep_merged.json()["errors"]["items.0.display"].is_array(),
        "got: {}",
        create_rep_merged.json()
    );

    let created_entry = app
        .post("/admin/_records/entries")
        .acting_as(&admin)
        .json(json!({
            "name": "Mục hợp lệ",
            "kind": "single",
            "items": [{ "label": "Cỡ bánh", "display": "buttons" }],
        }))
        .await;
    created_entry.assert_status(201);
    let entry_key = created_entry.json()["key"].as_str().unwrap().to_owned();

    let update_both = app
        .patch(format!("/admin/_records/entries/{entry_key}"))
        .acting_as(&admin)
        .json(json!({
            "name": "",
            "kind": "not_an_option",
        }))
        .await;
    update_both.assert_status(422);
    assert!(
        update_both.json()["errors"]["name"].is_array(),
        "got: {}",
        update_both.json()
    );
    assert!(
        update_both.json()["errors"]["kind"].is_array(),
        "got: {}",
        update_both.json()
    );

    let update_rep_merged = app
        .patch(format!("/admin/_records/entries/{entry_key}"))
        .acting_as(&admin)
        .json(json!({
            "name": "",
            "items": [{ "label": "", "display": "bogus_display" }],
        }))
        .await;
    update_rep_merged.assert_status(422);
    assert!(
        update_rep_merged.json()["errors"]["name"].is_array(),
        "got: {}",
        update_rep_merged.json()
    );
    assert!(
        update_rep_merged.json()["errors"]["items.0.label"].is_array(),
        "got: {}",
        update_rep_merged.json()
    );
    assert!(
        update_rep_merged.json()["errors"]["items.0.display"].is_array(),
        "got: {}",
        update_rep_merged.json()
    );

    Ok(())
}
