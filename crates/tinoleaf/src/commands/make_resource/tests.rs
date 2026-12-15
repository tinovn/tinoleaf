use std::collections::BTreeMap;

use super::{Related, generate_resource, title_column};
use crate::commands::Lang;
use crate::commands::model_parser::parse;

/// The lines that are code, without comments: what the generated program does.
fn code(text: &str) -> String {
    text.lines()
        .filter(|line| !line.trim_start().starts_with("//"))
        .collect::<Vec<_>>()
        .join("\n")
}

fn product() -> super::Generated {
    let product = parse(include_str!("../fixtures/product.rs"), None).unwrap();
    let related = BTreeMap::from([(
        "Category".to_owned(),
        Related {
            title: Some("name".to_owned()),
            key: Some("id".to_owned()),
        },
    )]);
    generate_resource("Product", Some(&product), &related, Lang::Vi)
}

#[test]
fn the_policy_refuses_all_five_abilities() {
    let generated = product();
    let policy = code(&generated.policy);
    assert_eq!(policy.matches("        false").count(), 5, "{policy}");
    assert!(!policy.contains("true"), "{policy}");
    for ability in ["view_any", "view", "create", "update", "delete"] {
        assert!(policy.contains(&format!("pub fn {ability}(")), "{ability}");
    }
    assert_eq!(
        generated
            .policy
            .matches("// TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin")
            .count(),
        5
    );
}

#[test]
fn sensitive_fields_of_a_user_stay_out_of_inputs_columns_and_search() {
    let user = parse(include_str!("../fixtures/user.rs"), None).unwrap();
    let generated = generate_resource("User", Some(&user), &BTreeMap::new(), Lang::Vi);
    let resource = code(&generated.resource);
    for field in [
        "is_admin",
        "password",
        "remember_token",
        "api_token",
        "two_factor_secret",
        "email_verified_at",
    ] {
        assert!(!resource.contains(field), "{field} is in:\n{resource}");
        assert!(
            generated.left_out.iter().any(|(name, _)| name == field),
            "{field} is not listed"
        );
        assert!(
            generated.resource.contains(&format!("//! - `{field}`:")),
            "{field} is not in the header"
        );
    }
    for field in ["id", "created_at", "updated_at"] {
        assert!(
            !resource.contains(&format!("User::{field}")),
            "{field} is in:\n{resource}"
        );
    }
    assert!(resource.contains("TextColumn::make(User::email).searchable().sortable()"));
    assert!(resource.contains("unique(User::email, ignore = route(\"key\"))"));
    // What `login_guard` reads grants access: an admin who may edit users must not unlock one by mistake.
    assert!(!resource.contains("User::is_locked"));
    // `password` is required and left out: `create` says so.
    assert!(generated.resource.contains("// TODO(tinoleaf): password"));
    assert!(generated.checks.iter().any(|check| check.contains("password")));
}

#[test]
fn a_product_maps_each_kind_of_field() {
    let generated = product();
    let resource = &generated.resource;
    for line in [
        "use crate::models::{Category, Product, User};",
        ".column(TextColumn::make(Product::category_id).relationship(Category::name))",
        ".column(TextColumn::make(Product::name).searchable().sortable())",
        ".column(MoneyColumn::make(Product::price).sortable())",
        ".column(MoneyColumn::make(Product::compare_price).sortable())",
        ".column(ToggleColumn::make(Product::is_visible))",
        ".field(Select::make(Product::category_id).relationship(Category::name).required())",
        ".field(MoneyInput::make(Product::price).required())",
        ".field(NumberInput::make(Product::stock))",
        ".field(Textarea::make(Product::description))",
        "#[validate(required, exists(Category::id))]\n    pub category_id: u64,",
        "#[validate(required, max_length(255), unique(Product::sku))]\n    pub sku: String,",
        "#[validate(required, max_length(255), unique(Product::sku, ignore = route(\"key\")))]\n    pub sku: Sometimes<String>,",
        "#[validate(required, min_value(0))]\n    pub price: i64,",
        "    pub stock: Sometimes<i32>,",
        "    pub is_visible: Sometimes<bool>,",
        "pub is_visible: Sometimes<bool>,",
        "#[validate(max_length(10_000))]\n    pub description: Option<String>,",
        "pub compare_price: Sometimes<Option<i64>>,",
        "#[laravel::input(fills = Product)]",
        "create!(Product { ..input }).await",
        "update!(record { ..input }).await?;",
        "const SLUG: &'static str = \"products\";",
    ] {
        assert!(resource.contains(line), "missing {line:?} in:\n{resource}");
    }
    assert!(!resource.contains("Product::id"));
    assert!(!resource.contains("serde(default)"), "{resource}");
    assert!(!resource.contains(".column(TextColumn::make(Product::description))"));
    assert!(
        generated.checks.iter().any(|check| check.contains("sku")),
        "{:?}",
        generated.checks
    );
}

#[test]
fn an_order_leaves_its_enum_out_and_falls_back_without_a_title() {
    let order = parse(include_str!("../fixtures/order.rs"), None).unwrap();
    let generated = generate_resource("Order", Some(&order), &BTreeMap::new(), Lang::En);
    assert!(
        generated
            .left_out
            .contains(&("status".to_owned(), "type OrderStatus has no input yet".to_owned()))
    );
    assert!(
        generated
            .resource
            .contains(".column(NumberColumn::make(Order::customer_id))")
    );
    assert!(
        generated
            .resource
            .contains(".field(DateTimePicker::make(Order::placed_at).required())")
    );
    assert!(generated.resource.contains("use laravel::time::Timestamp;"));
    assert!(
        generated
            .resource
            .contains(".column(MoneyColumn::make(Order::total).sortable())")
    );
    assert!(
        generated
            .checks
            .iter()
            .any(|check| check.starts_with("Check customer_id")),
        "{:?}",
        generated.checks
    );
    assert!(!generated.resource.contains("exists("));
    // `status` is required and left out.
    assert!(generated.resource.contains("// TODO(tinoleaf): status is required"));
}

#[test]
fn dates_keys_and_owner_keys() {
    let source = r#"
        #[model]
        pub struct Holiday {
            pub id: u64,
            pub country_code: String,
            pub name: String,
            pub day: Date,
            pub author_email: Option<String>,
            #[belongs_to(foreign_key = "country_code")]
            pub country: BelongsTo<Country>,
            #[belongs_to(foreign_key = "author_email", owner_key = "email")]
            pub author: BelongsTo<Option<User>>,
        }
    "#;
    let holiday = parse(source, None).unwrap();
    let related = BTreeMap::from([
        (
            "Country".to_owned(),
            Related {
                title: Some("name".to_owned()),
                key: Some("code".to_owned()),
            },
        ),
        (
            "User".to_owned(),
            Related {
                title: Some("name".to_owned()),
                key: Some("id".to_owned()),
            },
        ),
    ]);
    let generated = generate_resource("Holiday", Some(&holiday), &related, Lang::En);
    let resource = &generated.resource;
    assert!(resource.contains("use laravel::time::civil::Date;"), "{resource}");
    assert!(resource.contains(".field(DatePicker::make(Holiday::day).required())"));
    assert!(resource.contains("#[validate(required, exists(Country::code))]\n    pub country_code: String,"));
    // Through `owner_key`: a plain input, no `exists` on the wrong column.
    assert!(resource.contains(".field(TextInput::make(Holiday::author_email))"));
    assert!(!resource.contains("exists(User::"));
    assert!(
        generated
            .checks
            .iter()
            .any(|check| check.starts_with("Check author_email"))
    );
}

#[test]
fn without_generate_the_resource_is_empty_and_writes_nothing() {
    let generated = generate_resource("Product", None, &BTreeMap::new(), Lang::Vi);
    assert!(
        generated
            .resource
            .contains("#[laravel::input]\n#[validate(authenticated)]\npub struct ProductCreateInput {}")
    );
    assert!(generated.resource.contains("Err(laravel::abort(501))"));
    assert!(!generated.resource.contains("Sometimes"));
    assert!(generated.left_out.is_empty());
}

#[test]
fn a_title_is_the_first_naming_column() {
    let customer = parse(include_str!("../fixtures/customer.rs"), None).unwrap();
    assert_eq!(title_column(&customer).as_deref(), Some("name"));
    let user = parse(include_str!("../fixtures/user.rs"), None).unwrap();
    assert_eq!(title_column(&user).as_deref(), Some("name"));
    let order = parse(include_str!("../fixtures/order.rs"), None).unwrap();
    assert_eq!(title_column(&order).as_deref(), Some("code"));
}

#[test]
fn a_model_with_deleted_at_gets_the_trash_with_both_abilities_refused() {
    let model = parse(
        "use laravel::model::model;\nuse laravel::time::Timestamp;\n\n#[model]\npub struct Coupon {\n    \
         pub id: u64,\n    pub code: String,\n    pub deleted_at: Option<Timestamp>,\n    \
         pub created_at: Timestamp,\n    pub updated_at: Timestamp,\n}\n",
        None,
    )
    .unwrap();
    let generated = generate_resource("Coupon", Some(&model), &BTreeMap::new(), Lang::En);
    let resource = code(&generated.resource);
    for line in [
        ".action(RestoreAction)",
        ".action(ForceDeleteAction)",
        ".bulk_action(BulkRestoreAction)",
        ".bulk_action(BulkForceDeleteAction)",
        "fn soft_delete_column() -> Option<Column<Coupon, Option<Timestamp>>> {",
        "Some(Coupon::deleted_at)",
        "CouponPolicy::restore(user, record)",
        "CouponPolicy::force_delete(user, record)",
        "use laravel::model::{Column, create, update};",
        "use laravel::time::Timestamp;",
    ] {
        assert!(resource.contains(line), "{line}\n{resource}");
    }
    let policy = code(&generated.policy);
    assert_eq!(policy.matches("        false").count(), 7, "{policy}");
    assert!(policy.contains("pub fn restore(_user: &User, _record: &Coupon) -> bool {"));
    assert!(policy.contains("pub fn force_delete(_user: &User, _record: &Coupon) -> bool {"));
    assert!(
        generated
            .policy
            .contains("// TODO(tinoleaf): who may restore from the trash?")
    );
    assert!(
        generated
            .policy
            .contains("// TODO(tinoleaf): who may? A force delete cannot be undone.")
    );

    // Without deleted_at nothing about the trash is written.
    let plain = product();
    assert!(!plain.resource.contains("Restore") && !plain.resource.contains("soft_delete_column"));
    assert!(!plain.policy.contains("restore"));
}
