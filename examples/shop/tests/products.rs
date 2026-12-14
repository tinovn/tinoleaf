//! The product resource as an admin uses it: list, search, filter, create, edit, delete.

mod support;

use app::models::Product;
use laravel::testing::prelude::*;
use serde_json::json;
use support::{admin, assert_schema, category, product};

// docs:start products-test
#[laravel::test]
async fn an_admin_manages_products(app: Application) {
    let admin = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let breads = category("Bánh mì", "banh-mi").await;
    product(&cakes, "Bánh kem dâu", "BK-0142", 390_000).await;
    product(&breads, "Bánh mì bơ tỏi", "BM-0031", 45_000).await;

    // Search by SKU, filter by category.
    let found = app.get("/admin/_rows/products?q=bm-0031").acting_as(&admin).await;
    found.assert_ok();
    assert_schema("Rows", &found);
    assert_eq!(found.json()["data"][0]["name"], "Bánh mì bơ tỏi");
    let filtered = app
        .get(format!("/admin/_rows/products?filter[category_id]={}", cakes.id))
        .acting_as(&admin)
        .await;
    assert_eq!(filtered.json()["total"], 1);

    // A taken SKU is refused with a message in Vietnamese.
    let taken = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({ "name": "Bánh mới", "sku": "BK-0142", "price": 100_000, "category_id": cakes.id }))
        .await;
    taken.assert_status(422);
    assert_schema("ValidationError", &taken);

    // Stock and visibility left out take the database defaults.
    let created = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({ "name": "Tiramisu hộp", "sku": "BK-0188", "price": 120_000, "category_id": cakes.id }))
        .await;
    created.assert_status(201);
    assert_schema("Saved", &created);
    let tiramisu = Product::query()
        .filter(Product::sku.eq("BK-0188"))
        .first()
        .await
        .unwrap()
        .unwrap();
    assert_eq!((tiramisu.stock, tiramisu.is_visible), (0, true));

    let path = format!("/admin/_records/products/{}", tiramisu.id);
    app.patch(&path)
        .acting_as(&admin)
        .json(json!({ "price": 125_000, "is_visible": false }))
        .await
        .assert_ok();
    let tiramisu = Product::find(tiramisu.id).await.unwrap().unwrap();
    assert_eq!(
        (tiramisu.price, tiramisu.is_visible, tiramisu.name.as_str()),
        (125_000, false, "Tiramisu hộp")
    );

    app.delete(&path).acting_as(&admin).await.assert_status(204);
    assert!(Product::find(tiramisu.id).await.unwrap().is_none());
}
// docs:end

#[laravel::test]
async fn a_price_below_zero_is_refused(app: Application) {
    let admin = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let response = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({ "name": "Bánh lỗi", "sku": "BK-0999", "price": -1, "category_id": cakes.id }))
        .await;
    response.assert_status(422);
    assert!(response.json()["errors"]["price"].is_array(), "{}", response.json());
}
