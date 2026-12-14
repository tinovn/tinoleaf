//! A category that still has products cannot be deleted: the admin gets a message instead of a database
//! error.

mod support;

use app::models::Category;
use laravel::testing::prelude::*;
use serde_json::json;
use support::{admin, assert_schema, category, product};

#[laravel::test]
async fn a_category_with_products_stays(app: Application) {
    let admin = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let empty = category("Theo mùa", "theo-mua").await;
    product(&cakes, "Bánh kem dâu", "BK-0142", 390_000).await;

    let refused = app
        .delete(format!("/admin/_records/categories/{}", cakes.id))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    refused.assert_status(409);
    assert_schema("Error", &refused);
    assert!(
        refused.json()["message"].as_str().unwrap().contains("còn 1 sản phẩm"),
        "{}",
        refused.json()
    );
    assert!(Category::find(cakes.id).await.unwrap().is_some());

    app.delete(format!("/admin/_records/categories/{}", empty.id))
        .acting_as(&admin)
        .await
        .assert_status(204);
}

#[laravel::test]
async fn a_slug_is_lowercase_ascii(app: Application) {
    let admin = admin().await;
    let response = app
        .post("/admin/_records/categories")
        .acting_as(&admin)
        .json(json!({ "name": "Đồ uống", "slug": "Đồ uống" }))
        .await;
    response.assert_status(422);
    assert!(response.json()["errors"]["slug"].is_array(), "{}", response.json());
}
