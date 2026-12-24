//! Vietnamese validation translation on panel data endpoints (`Locale::Vi` vs `Locale::En`):
//! covers all 138 unique default framework templates from Rust and Go, form and action-dialog field
//! labels, nested keys (`items.0.name`), `:min`/`:max` substitution, custom `.message("…")`
//! preservation, and Tinoleaf's own messages.

mod common;

use common::{Category, CategoryResource, Product, TestRenderer, User, assert_schema, category, product, user};
use laravel::db::Builder;
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use laravel::validation::{InvalidInput, Sometimes, invalid};
use serde_json::json;
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

/// Every unique default English validation template from:
/// - `laravel-rust-http-0.3.0/src/validation/messages.rs` (`fn default`: 113 match arms, 112 unique)
/// - `go.laravel.com@v0.3.0/validation/messages.go` (`var messages`: 140 entries + fallback, 135 unique)
///
/// The two frameworks share 109 unique templates and together define 138 unique templates.
const FRAMEWORK_DEFAULT_TEMPLATES: &[&str] = &[
    "The :attribute failed to upload.",
    "The :attribute field and :other must be different.",
    "The :attribute field confirmation does not match.",
    "The :attribute field contains an unauthorized value.",
    "The :attribute field format is invalid.",
    "The :attribute field has a duplicate value.",
    "The :attribute field has invalid image dimensions.",
    "The :attribute field is invalid.",
    "The :attribute field is missing a required value.",
    "The :attribute field is prohibited unless :other is in :values.",
    "The :attribute field is prohibited when :other is :value.",
    "The :attribute field is prohibited when :other is accepted.",
    "The :attribute field is prohibited when :other is declined.",
    "The :attribute field is prohibited.",
    "The :attribute field is required unless :other is in :values.",
    "The :attribute field is required when :other is :value.",
    "The :attribute field is required when :other is accepted.",
    "The :attribute field is required when :other is declined.",
    "The :attribute field is required when :values are present.",
    "The :attribute field is required when :values is not present.",
    "The :attribute field is required when :values is present.",
    "The :attribute field is required when none of :values are present.",
    "The :attribute field is required.",
    "The :attribute field must be :digits digits.",
    "The :attribute field must be :size characters.",
    "The :attribute field must be :size kilobytes.",
    "The :attribute field must be :size.",
    "The :attribute field must be a date after :date.",
    "The :attribute field must be a date after or equal to :date.",
    "The :attribute field must be a date after or equal to today.",
    "The :attribute field must be a date after today.",
    "The :attribute field must be a date before :date.",
    "The :attribute field must be a date before or equal to :date.",
    "The :attribute field must be a date before or equal to today.",
    "The :attribute field must be a date before today.",
    "The :attribute field must be a date equal to :date.",
    "The :attribute field must be a file of type: :values.",
    "The :attribute field must be a file.",
    "The :attribute field must be a finite number.",
    "The :attribute field must be a list.",
    "The :attribute field must be a multiple of :value.",
    "The :attribute field must be a number.",
    "The :attribute field must be a single character.",
    "The :attribute field must be a string.",
    "The :attribute field must be a valid Base64 string.",
    "The :attribute field must be a valid IP address.",
    "The :attribute field must be a valid IPv4 address.",
    "The :attribute field must be a valid IPv6 address.",
    "The :attribute field must be a valid JSON string.",
    "The :attribute field must be a valid MAC address.",
    "The :attribute field must be a valid ULID.",
    "The :attribute field must be a valid URL.",
    "The :attribute field must be a valid UUID.",
    "The :attribute field must be a valid date.",
    "The :attribute field must be a valid email address.",
    "The :attribute field must be a valid hexadecimal color.",
    "The :attribute field must be a valid timezone.",
    "The :attribute field must be accepted when :other is :value.",
    "The :attribute field must be accepted.",
    "The :attribute field must be an array.",
    "The :attribute field must be an image.",
    "The :attribute field must be an integer.",
    "The :attribute field must be at least :min characters.",
    "The :attribute field must be at least :min kilobytes.",
    "The :attribute field must be at least :min.",
    "The :attribute field must be between :min and :max characters.",
    "The :attribute field must be between :min and :max digits.",
    "The :attribute field must be between :min and :max kilobytes.",
    "The :attribute field must be between :min and :max.",
    "The :attribute field must be declined when :other is :value.",
    "The :attribute field must be declined.",
    "The :attribute field must be encoded in :encoding.",
    "The :attribute field must be greater than :value characters.",
    "The :attribute field must be greater than :value kilobytes.",
    "The :attribute field must be greater than :value.",
    "The :attribute field must be greater than or equal to :value characters.",
    "The :attribute field must be greater than or equal to :value kilobytes.",
    "The :attribute field must be greater than or equal to :value.",
    "The :attribute field must be less than :value characters.",
    "The :attribute field must be less than :value kilobytes.",
    "The :attribute field must be less than :value.",
    "The :attribute field must be less than or equal to :value characters.",
    "The :attribute field must be less than or equal to :value kilobytes.",
    "The :attribute field must be less than or equal to :value.",
    "The :attribute field must be lowercase.",
    "The :attribute field must be missing unless :other is :value.",
    "The :attribute field must be missing when :other is :value.",
    "The :attribute field must be missing when :values are present.",
    "The :attribute field must be missing when :values is present.",
    "The :attribute field must be missing.",
    "The :attribute field must be present unless :other is :value.",
    "The :attribute field must be present when :other is :value.",
    "The :attribute field must be present when :values are present.",
    "The :attribute field must be present when :values is present.",
    "The :attribute field must be present.",
    "The :attribute field must be true or false.",
    "The :attribute field must be uppercase.",
    "The :attribute field must contain :size items.",
    "The :attribute field must contain at least one letter.",
    "The :attribute field must contain at least one number.",
    "The :attribute field must contain at least one of the following keys: :values.",
    "The :attribute field must contain at least one symbol.",
    "The :attribute field must contain at least one uppercase and one lowercase letter.",
    "The :attribute field must contain entries for: :values.",
    "The :attribute field must end with one of the following: :values.",
    "The :attribute field must exist in :other.",
    "The :attribute field must have :decimal decimal places.",
    "The :attribute field must have :value items or more.",
    "The :attribute field must have a value.",
    "The :attribute field must have at least :min digits.",
    "The :attribute field must have at least :min items.",
    "The :attribute field must have between :min and :max items.",
    "The :attribute field must have less than :value items.",
    "The :attribute field must have more than :value items.",
    "The :attribute field must have one of the following extensions: :values.",
    "The :attribute field must match :other.",
    "The :attribute field must match the format :format.",
    "The :attribute field must not be greater than :max bytes.",
    "The :attribute field must not be greater than :max characters.",
    "The :attribute field must not be greater than :max kilobytes.",
    "The :attribute field must not be greater than :max.",
    "The :attribute field must not contain any of the following: :values.",
    "The :attribute field must not end with one of the following: :values.",
    "The :attribute field must not have more than :max digits.",
    "The :attribute field must not have more than :max items.",
    "The :attribute field must not have more than :value items.",
    "The :attribute field must not start with one of the following: :values.",
    "The :attribute field must only contain letters and numbers.",
    "The :attribute field must only contain letters, numbers, dashes, and underscores.",
    "The :attribute field must only contain letters.",
    "The :attribute field must only contain single-byte alphanumeric characters and symbols.",
    "The :attribute field must only contain the following keys: :values.",
    "The :attribute field must start with one of the following: :values.",
    "The :attribute field prohibits :other from being present.",
    "The :attribute has already been taken.",
    "The given :attribute has appeared in a data leak. Please choose a different :attribute.",
    "The password is incorrect.",
    "The selected :attribute is invalid.",
];

fn has_placeholder(template: &str, token: &str) -> bool {
    let mut rest = template;
    while let Some(idx) = rest.find(token) {
        let after = &rest[idx + token.len()..];
        let continues = after
            .as_bytes()
            .first()
            .is_some_and(|b| b.is_ascii_alphabetic() || *b == b'_');
        if !continues {
            return true;
        }
        rest = after;
    }
    false
}

fn render_sample(template: &str) -> String {
    template
        .replace(":attribute", "name")
        .replace(":min", "3")
        .replace(":max", "12")
        .replace(":size", "5")
        .replace(":values", "a, b")
        .replace(":value", "8")
        .replace(":other", "status")
        .replace(":date", "2026-01-01")
        .replace(":digits", "6")
        .replace(":decimal", "2")
        .replace(":format", "Y-m-d")
        .replace(":encoding", "utf-8")
}

#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct DefaultProductCreate {
    #[validate(required, min_length(3), max_length(12))]
    pub name: String,
    #[validate(required, unique(Product::sku))]
    pub sku: String,
    #[validate(required, exists(Category::id))]
    pub category_id: u64,
    #[validate(required, min_value(0), max_value(1000))]
    pub price: i64,
    #[serde(default)]
    pub visible: bool,
    /// Optional trigger used to verify custom `.message("…")`, nested keys, and all 138 templates.
    #[fill(skip)]
    #[validate(max_length(5).message("Ghi chú riêng của app tối đa 5 ký tự."))]
    pub note: Option<String>,
}

#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct DefaultProductUpdate {
    #[validate(required, min_length(3), max_length(12))]
    pub name: Sometimes<String>,
    #[validate(required, unique(Product::sku, ignore = route("key")))]
    pub sku: Sometimes<String>,
    #[validate(required, exists(Category::id))]
    pub category_id: Sometimes<u64>,
    #[validate(required, min_value(0), max_value(1000))]
    pub price: Sometimes<i64>,
    pub visible: Sometimes<bool>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct CancelActionInput {
    #[validate(required, min_length(10), max_length(50))]
    pub reason: String,
}

fn cancel_action() -> Action<Product, User, TypedInput<CancelActionInput>> {
    Action::with_input::<CancelActionInput>("cancel-item", "Huỷ sản phẩm")
        .field(Textarea::make_untyped("reason").label("Lý do hủy").required())
        .can_run(|user: &User, _product: &Product| user.role == "admin")
        .handle(|_ctx, product: Product, _input: CancelActionInput| async move {
            Ok(ActionOutcome::success(format!("Đã huỷ {}", product.name)))
        })
}

fn emit_all_templates_action() -> HeaderAction<User> {
    HeaderAction::make("check-all-templates", "Kiểm tra bảng dịch")
        .field(TextInput::make_untyped("name").label("Tiêu đề"))
        .can_run(|user: &User| user.role == "admin")
        .handle(|_ctx| async move {
            let mut errors = InvalidInput::new();
            for template in FRAMEWORK_DEFAULT_TEMPLATES {
                errors.add("name", render_sample(template));
            }
            Err(errors.into())
        })
}

fn nested_error_action() -> HeaderAction<User> {
    HeaderAction::make("check-nested", "Kiểm tra trường con")
        .field(TextInput::make_untyped("items").label("Danh sách món"))
        .can_run(|user: &User| user.role == "admin")
        .handle(|_ctx| async move {
            invalid!(
                "items.0.name" => "The items.0.name field is required.",
                "items.1.price" => "The items.1.price field must be at least 5.",
            );
        })
}

struct DefaultValidationProductResource;

impl Resource for DefaultValidationProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = DefaultProductCreate;
    type UpdateInput = DefaultProductUpdate;

    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(TextColumn::make(Product::name).label("Tên sản phẩm"))
            .column(TextColumn::make(Product::sku).label("SKU"))
            .header_action(emit_all_templates_action())
            .header_action(nested_error_action())
            .action(cancel_action())
            .action(EditAction)
    }
    fn form(form: Form<Product>) -> Form<Product> {
        form.field(TextInput::make(Product::name).label("Tên sản phẩm").required())
            .field(TextInput::make(Product::sku).label("SKU").required())
            .field(
                Select::make(Product::category_id)
                    .label("Danh mục")
                    .relationship(Category::name)
                    .required(),
            )
            .field(MoneyInput::make(Product::price).label("Giá bán").required())
            .field(Toggle::make(Product::visible).label("Hiện"))
    }
    fn query(_user: &User) -> Builder<Product> {
        Product::query()
    }
    fn can_view_any(user: &User) -> bool {
        common::can_use_panel(user)
    }
    fn can_view(user: &User, _record: &Product) -> bool {
        common::can_use_panel(user)
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin" || user.role == "staff"
    }
    fn can_update(user: &User, _record: &Product) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &Product) -> bool {
        user.role == "admin"
    }
    async fn create(input: DefaultProductCreate) -> laravel::Result<Product> {
        create!(Product { ..input }).await
    }
    async fn update(mut record: Product, input: DefaultProductUpdate) -> laravel::Result<Product> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn app_with_locale(locale: Locale) -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(move || {
        Panel::make("admin")
            .brand("Tiệm bánh Lá")
            .locale(locale)
            .access(common::can_use_panel)
            .resource::<DefaultValidationProductResource>()
            .resource::<CategoryResource>()
    });
    common::configure_with(provider).create()
}

fn vi_app() -> Application {
    app_with_locale(Locale::Vi)
}

fn en_app() -> Application {
    app_with_locale(Locale::En)
}

#[laravel::test(app = vi_app)]
async fn every_framework_default_template_is_translated_in_vi_panel(app: Application) {
    assert_eq!(FRAMEWORK_DEFAULT_TEMPLATES.len(), 138);
    let admin = user("admin").await;
    let response = app
        .post("/admin/_action/products/check-all-templates")
        .acting_as(&admin)
        .json(json!({}))
        .await;
    response.assert_status(422);
    assert_schema("ValidationError", &response.json());
    let messages = response.json()["errors"]["name"].as_array().unwrap().clone();
    assert_eq!(messages.len(), FRAMEWORK_DEFAULT_TEMPLATES.len());

    for (template, got_val) in FRAMEWORK_DEFAULT_TEMPLATES.iter().zip(messages.iter()) {
        let english = render_sample(template);
        let got = got_val.as_str().unwrap();
        assert_ne!(got, english, "untranslated template: {template}");
        for placeholder in [
            ":attribute",
            ":Attribute",
            ":min",
            ":max",
            ":size",
            ":values",
            ":value",
            ":other",
            ":date",
            ":digits",
            ":decimal",
            ":format",
            ":encoding",
        ] {
            assert!(
                !got.contains(placeholder),
                "unresolved placeholder {placeholder} in {got:?} for {template}"
            );
        }
        if template.contains(":attribute") {
            assert!(
                got.contains("Tiêu đề") || got.contains("tiêu đề"),
                "missing field label in {got:?} for {template}"
            );
        }
        for (token, expected) in [
            (":min", "3"),
            (":max", "12"),
            (":size", "5"),
            (":values", "a, b"),
            (":value", "8"),
            (":other", "status"),
            (":date", "2026-01-01"),
            (":digits", "6"),
            (":decimal", "2"),
            (":format", "Y-m-d"),
            (":encoding", "utf-8"),
        ] {
            if has_placeholder(template, token) {
                assert!(
                    got.contains(expected),
                    "missing substituted {token}={expected} in {got:?} for {template}"
                );
            }
        }
    }
}

#[laravel::test(app = en_app)]
async fn every_framework_default_template_stays_english_in_en_panel(app: Application) {
    let admin = user("admin").await;
    let response = app
        .post("/admin/_action/products/check-all-templates")
        .acting_as(&admin)
        .json(json!({}))
        .await;
    response.assert_status(422);
    let messages = response.json()["errors"]["name"].as_array().unwrap().clone();
    assert_eq!(messages.len(), FRAMEWORK_DEFAULT_TEMPLATES.len());
    for (template, got_val) in FRAMEWORK_DEFAULT_TEMPLATES.iter().zip(messages.iter()) {
        assert_eq!(got_val.as_str().unwrap(), render_sample(template));
    }
}

#[laravel::test(app = vi_app)]
async fn vi_panel_translates_records_actions_nested_keys_and_preserves_overrides(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let internal = category("Nội bộ").await;
    let existing = product("Bánh kem dâu", "BK-01", &cakes, None, true).await;

    // Missing required fields use the form's field labels.
    let missing = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({ "category_id": cakes.id, "price": 100 }))
        .await;
    missing.assert_status(422);
    assert_schema("ValidationError", &missing.json());
    assert_eq!(missing.json()["errors"]["name"][0], "Nhập tên sản phẩm.");
    assert_eq!(missing.json()["errors"]["sku"][0], "Nhập SKU.");

    // Duplicate unique SKU.
    let taken = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({ "name": "Bánh mới", "sku": "BK-01", "category_id": cakes.id, "price": 100 }))
        .await;
    taken.assert_status(422);
    assert_eq!(taken.json()["errors"]["sku"][0], "SKU đã có, hãy dùng giá trị khác.");

    // :min and :max on strings and numbers, plus custom app .message(...) preserved.
    let bounds = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "ab",
            "sku": "BK-02",
            "category_id": cakes.id,
            "price": -5,
            "note": "quá dài rồi",
        }))
        .await;
    bounds.assert_status(422);
    assert_eq!(bounds.json()["errors"]["name"][0], "Tên sản phẩm cần ít nhất 3 ký tự.");
    assert_eq!(bounds.json()["errors"]["price"][0], "Giá bán phải lớn hơn hoặc bằng 0.");
    assert_eq!(
        bounds.json()["errors"]["note"][0],
        "Ghi chú riêng của app tối đa 5 ký tự."
    );

    let upper = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "Bánh kem rất dài",
            "sku": "BK-03",
            "category_id": cakes.id,
            "price": 2000,
        }))
        .await;
    upper.assert_status(422);
    assert_eq!(upper.json()["errors"]["name"][0], "Tên sản phẩm dài tối đa 12 ký tự.");
    assert_eq!(upper.json()["errors"]["price"][0], "Giá bán không được lớn hơn 1000.");

    // PATCH _records also translates unique and max_length.
    let other = product("Bánh mì", "BM-01", &cakes, None, true).await;
    let patch_dup = app
        .patch(format!("/admin/_records/products/{}", other.id))
        .acting_as(&admin)
        .json(json!({ "sku": "BK-01" }))
        .await;
    patch_dup.assert_status(422);
    assert_eq!(
        patch_dup.json()["errors"]["sku"][0],
        "SKU đã có, hãy dùng giá trị khác."
    );

    // Tinoleaf's own check_relations message is preserved.
    let forbidden_choice = app
        .post("/admin/_records/products")
        .acting_as(&staff)
        .json(json!({ "name": "Bánh mới", "sku": "ST-01", "category_id": internal.id, "price": 100 }))
        .await;
    forbidden_choice.assert_status(422);
    assert_eq!(
        forbidden_choice.json()["errors"]["category_id"][0],
        "Lựa chọn này không có trong danh sách."
    );

    // Custom action dialog fields translate with dialog labels.
    let missing_reason = app
        .post("/admin/_action/products/cancel-item")
        .acting_as(&admin)
        .json(json!({ "key": existing.id.to_string(), "data": {} }))
        .await;
    missing_reason.assert_status(422);
    assert_eq!(missing_reason.json()["errors"]["reason"][0], "Nhập lý do hủy.");

    let short_reason = app
        .post("/admin/_action/products/cancel-item")
        .acting_as(&admin)
        .json(json!({ "key": existing.id.to_string(), "data": { "reason": "ngắn" } }))
        .await;
    short_reason.assert_status(422);
    assert_eq!(
        short_reason.json()["errors"]["reason"][0],
        "Lý do hủy cần ít nhất 10 ký tự."
    );

    // Nested error keys (items.0.name, items.1.price) use the root field's label.
    let nested = app
        .post("/admin/_action/products/check-nested")
        .acting_as(&admin)
        .json(json!({}))
        .await;
    nested.assert_status(422);
    assert_eq!(nested.json()["errors"]["items.0.name"][0], "Nhập danh sách món.");
    assert_eq!(
        nested.json()["errors"]["items.1.price"][0],
        "Danh sách món phải lớn hơn hoặc bằng 5."
    );
}

#[laravel::test(app = en_app)]
async fn en_panel_keeps_english_messages_and_preserves_app_overrides(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let internal = category("Nội bộ").await;
    let existing = product("Bánh kem dâu", "BK-01", &cakes, None, true).await;

    let missing = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({ "category_id": cakes.id, "price": 100 }))
        .await;
    missing.assert_status(422);
    assert_eq!(missing.json()["errors"]["name"][0], "The name field is required.");
    assert_eq!(missing.json()["errors"]["sku"][0], "The sku field is required.");

    let taken = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({ "name": "Bánh mới", "sku": "BK-01", "category_id": cakes.id, "price": 100 }))
        .await;
    taken.assert_status(422);
    assert_eq!(taken.json()["errors"]["sku"][0], "The sku has already been taken.");

    let short = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "ab",
            "sku": "BK-02",
            "category_id": cakes.id,
            "price": 100,
            "note": "quá dài rồi",
        }))
        .await;
    short.assert_status(422);
    assert_eq!(
        short.json()["errors"]["name"][0],
        "The name field must be at least 3 characters."
    );
    assert_eq!(
        short.json()["errors"]["note"][0],
        "Ghi chú riêng của app tối đa 5 ký tự."
    );

    let choice = app
        .post("/admin/_records/products")
        .acting_as(&staff)
        .json(json!({ "name": "Bánh mới", "sku": "ST-01", "category_id": internal.id, "price": 100 }))
        .await;
    choice.assert_status(422);
    assert_eq!(
        choice.json()["errors"]["category_id"][0],
        "This choice is not in the list."
    );

    let action_missing = app
        .post("/admin/_action/products/cancel-item")
        .acting_as(&admin)
        .json(json!({ "key": existing.id.to_string(), "data": {} }))
        .await;
    action_missing.assert_status(422);
    assert_eq!(
        action_missing.json()["errors"]["reason"][0],
        "The reason field is required."
    );
}
