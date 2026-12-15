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
    assert_eq!(taken.json()["errors"]["sku"][0], "SKU đã có, hãy dùng giá trị khác.");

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

    // Delete moves the product to the trash; force delete then removes it for good.
    app.delete(&path).acting_as(&admin).await.assert_status(204);
    let trashed = Product::find(tiramisu.id).await.unwrap().unwrap();
    assert!(trashed.deleted_at.is_some());
    app.post("/admin/_action/products/force_delete")
        .acting_as(&admin)
        .json(json!({ "key": tiramisu.id.to_string() }))
        .await
        .assert_ok();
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

#[laravel::test]
async fn product_array_fields_and_customer_radio_schema_work(app: Application) {
    let admin = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;

    // Schemas for products and customers pass v1.3 JSON Schema: products uses 2 tabs + 3-col fieldset,
    // and exposes the multi-value field kinds across its sections.
    let prod_schema = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
    prod_schema.assert_ok();
    assert_schema("Page", &prod_schema);
    let prod_form = prod_schema.json()["form"].clone();
    assert_eq!(prod_form["sections"], json!([]));
    let tabs = prod_form["tabs"].as_array().unwrap();
    assert_eq!(tabs.len(), 2);
    assert_eq!(tabs[0]["id"], "thong-tin");
    assert_eq!(tabs[0]["sections"][0]["columns"], 3);
    assert_eq!(tabs[0]["sections"][0]["fields"], json!([]));
    let tab1_items = tabs[0]["sections"][0]["items"].as_array().unwrap();
    assert!(
        tab1_items
            .iter()
            .any(|item| item["type"] == "fieldset" && item["title"] == "Giá & Tồn kho" && item["columns"] == 3)
    );
    let tab2_fields: Vec<_> = tabs[1]["sections"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|s| s["fields"].as_array().unwrap().iter())
        .collect();
    assert!(
        tab2_fields
            .iter()
            .any(|f| f["type"] == "tags" && f["name"] == "options")
    );
    assert!(
        tab2_fields
            .iter()
            .any(|f| f["type"] == "multi_select" && f["name"] == "allergens")
    );
    assert!(
        tab2_fields
            .iter()
            .any(|f| f["type"] == "checkbox_list" && f["name"] == "channels")
    );

    let cust_schema = app.get("/admin/_schema?page=customers/create").acting_as(&admin).await;
    cust_schema.assert_ok();
    assert_schema("Page", &cust_schema);
    let cust_fields = cust_schema.json()["form"]["sections"][0]["fields"]
        .as_array()
        .unwrap()
        .clone();
    assert!(
        cust_fields
            .iter()
            .any(|f| f["type"] == "radio" && f["name"] == "tier" && f["cards"] == true)
    );

    // Create with array fields and verify GET _records returns the stored arrays.
    let created = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "Bánh kem dâu đặc biệt",
            "sku": "BK-ARR-1",
            "price": 390_000,
            "category_id": cakes.id,
            "options": ["Ghi chữ", "Hộp quà"],
            "allergens": ["milk", "egg"],
            "channels": ["web", "pos"],
        }))
        .await;
    created.assert_status(201);
    let key = created.json()["key"].as_str().unwrap().to_owned();
    let path = format!("/admin/_records/products/{key}");

    let fetched = app.get(&path).acting_as(&admin).await;
    fetched.assert_ok();
    assert_schema("Record", &fetched);
    assert_eq!(fetched.json()["data"]["options"], json!(["Ghi chữ", "Hộp quà"]));
    assert_eq!(fetched.json()["data"]["allergens"], json!(["milk", "egg"]));
    assert_eq!(fetched.json()["data"]["channels"], json!(["web", "pos"]));

    // PATCH omitting array fields keeps them intact (Sometimes).
    app.patch(&path)
        .acting_as(&admin)
        .json(json!({ "price": 410_000 }))
        .await
        .assert_ok();
    let kept = app.get(&path).acting_as(&admin).await;
    assert_eq!(kept.json()["data"]["options"], json!(["Ghi chữ", "Hộp quà"]));
    assert_eq!(kept.json()["data"]["allergens"], json!(["milk", "egg"]));
    assert_eq!(kept.json()["data"]["channels"], json!(["web", "pos"]));

    // PATCH updating options persists all 3 tags.
    app.patch(&path)
        .acting_as(&admin)
        .json(json!({ "options": ["Ghi chữ", "Hộp quà", "Đá khô"] }))
        .await
        .assert_ok();
    let updated = app.get(&path).acting_as(&admin).await;
    assert_eq!(
        updated.json()["data"]["options"],
        json!(["Ghi chữ", "Hộp quà", "Đá khô"])
    );

    // Validation: max_items(6) and max_tag_length(32) on options.
    let too_many = app
        .patch(&path)
        .acting_as(&admin)
        .json(json!({ "options": ["1", "2", "3", "4", "5", "6", "7"] }))
        .await;
    too_many.assert_status(422);
    assert_schema("ValidationError", &too_many);
    assert!(too_many.json()["errors"]["options"].is_array());

    let too_long = app
        .patch(&path)
        .acting_as(&admin)
        .json(json!({ "options": ["a".repeat(33)] }))
        .await;
    too_long.assert_status(422);
    assert_schema("ValidationError", &too_long);
    assert!(
        too_long.json()["errors"]
            .as_object()
            .unwrap()
            .keys()
            .any(|k| k.starts_with("options")),
        "{}",
        too_long.json()
    );
}
