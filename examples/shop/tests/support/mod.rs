//! Shared by the Shop tests: people, a small catalog, and checks against `schema/v1`.

#![allow(dead_code, reason = "each test file uses part of it")]

use app::models::{Category, Product, User};
use laravel::model::create;
use laravel::testing::TestResponse;
use serde_json::Value;

/// May use the panel.
pub async fn admin() -> User {
    create!(User::factory() { is_admin: true }).await.unwrap()
}

/// Signs in to the shop, not to the panel.
pub async fn shopper() -> User {
    create!(User::factory() { is_admin: false }).await.unwrap()
}

pub async fn category(name: &str, slug: &str) -> Category {
    create!(Category { name, slug }).await.unwrap()
}

pub async fn product(category: &Category, name: &str, sku: &str, price: i64) -> Product {
    create!(Product {
        category,
        name,
        sku,
        price,
        stock: 10,
    })
    .await
    .unwrap()
}

/// Checks a JSON body against one definition of `schema/v1/tinoleaf.schema.json`.
pub fn assert_schema(definition: &str, response: &TestResponse) {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../schema/v1/tinoleaf.schema.json");
    let mut schema: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    schema["$ref"] = Value::from(format!("#/$defs/{definition}"));
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    let body = response.json();
    let errors: Vec<String> = validator
        .iter_errors(&body)
        .map(|error| format!("{error} at {}", error.instance_path()))
        .collect();
    assert!(
        errors.is_empty(),
        "{definition} does not match schema v1: {errors:#?}\n{body:#}"
    );
}

/// The headers `schema/v1/http-contract.md` §7 puts on every panel response.
pub fn assert_security_headers(response: &TestResponse) {
    response
        .assert_header("x-frame-options", "DENY")
        .assert_header("x-content-type-options", "nosniff")
        .assert_header("referrer-policy", "same-origin")
        .assert_header_contains("content-security-policy", "frame-ancestors 'none'");
}
