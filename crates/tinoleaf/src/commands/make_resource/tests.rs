use std::collections::BTreeMap;

use super::{generate_resource, title_column};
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
    let titles = BTreeMap::from([("Category".to_owned(), "name".to_owned())]);
    generate_resource("Product", Some(&product), &titles, Lang::Vi)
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
    // `is_locked` is not sensitive: an admin may lock an account.
    assert!(resource.contains("Toggle::make(User::is_locked)"));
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
        ".column(NumberColumn::make(Product::compare_price))",
        ".column(ToggleColumn::make(Product::is_visible))",
        ".field(Select::make(Product::category_id).relationship(Category::name).required())",
        ".field(MoneyInput::make(Product::price).required())",
        ".field(NumberInput::make(Product::stock))",
        ".field(TextInput::make(Product::description))",
        "#[validate(required, exists(Category::id))]\n    pub category_id: u64,",
        "#[validate(required, max_length(255), unique(Product::sku))]\n    pub sku: String,",
        "#[validate(required, max_length(255), unique(Product::sku, ignore = route(\"key\")))]\n    pub sku: Sometimes<String>,",
        "#[validate(required, min_value(0))]\n    pub price: i64,",
        "#[serde(default)]\n    pub stock: i32,",
        "#[serde(default)]\n    pub is_visible: bool,",
        "pub is_visible: Sometimes<bool>,",
        "#[validate(max_length(255))]\n    pub description: Option<String>,",
        "pub compare_price: Sometimes<Option<i64>>,",
        "#[laravel::input(fills = Product)]",
        "create!(Product { ..input }).await",
        "update!(record { ..input }).await?;",
        "const SLUG: &'static str = \"products\";",
    ] {
        assert!(resource.contains(line), "missing {line:?} in:\n{resource}");
    }
    assert!(!resource.contains("Product::id"));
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
