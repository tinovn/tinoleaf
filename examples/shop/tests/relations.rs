//! Related records under a record's page: a customer's orders, a category's products and a product's tags.

mod support;

use app::models::{Customer, Order, Tag};
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::{admin, assert_schema, category, product};

fn keys(body: &Value) -> Vec<String> {
    let mut keys: Vec<String> = body["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["_key"].as_str().unwrap().to_owned())
        .collect();
    keys.sort();
    keys
}

#[laravel::test]
async fn an_order_created_under_a_customer_belongs_to_that_customer(app: Application) {
    let admin = admin().await;
    let ngan = create!(Customer::factory() { name: "Nguyễn Kim Ngân" }).await.unwrap();
    let other = create!(Customer::factory() { name: "Trần Bình" }).await.unwrap();
    let theirs = create!(Order::factory() { code: "DH-1", customer_id: Some(other.id) })
        .await
        .unwrap();

    // Customer orders relation is `hidden_on_edit` + `allow_on_view`: absent on edit, writable on view.
    let edit_page = app
        .get(format!("/admin/_schema?page=customers/{}/edit", ngan.id))
        .acting_as(&admin)
        .await;
    edit_page.assert_ok();
    assert_schema("Page", &edit_page);
    assert!(edit_page.json().get("relations").is_none());

    let page = app
        .get(format!("/admin/_schema?page=customers/{}", ngan.id))
        .acting_as(&admin)
        .await;
    page.assert_ok();
    assert_schema("Page", &page);
    let relation = &page.json()["relations"][0];
    assert_eq!(relation["name"], "orders");
    assert_eq!(relation["can"]["create"], true);

    let created = app
        .post(format!("/admin/_relations/customers/{}/orders/_records", ngan.id))
        .acting_as(&admin)
        .json(json!({
            "code": "DH-2", "status": "new", "placed_at": "2026-12-15T09:30:00+07:00",
            "items_count": 2, "total": 780_000, "customer_id": other.id,
        }))
        .await;
    created.assert_status(201);
    let order = Order::query()
        .find(created.json()["key"].as_str().unwrap().parse::<u64>().unwrap())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(order.customer_id, Some(ngan.id));

    let rows = app
        .get(format!("/admin/_relations/customers/{}/orders/_rows", ngan.id))
        .acting_as(&admin)
        .await;
    rows.assert_ok();
    assert_eq!(keys(&rows.json()), vec![order.id.to_string()]);
    // Another customer's order is not one of this customer's.
    app.delete(format!(
        "/admin/_relations/customers/{}/orders/_records/{}",
        ngan.id, theirs.id
    ))
    .acting_as(&admin)
    .await
    .assert_status(404);
}

#[laravel::test]
async fn a_category_lists_its_products_and_a_product_takes_tags(app: Application) {
    let admin = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let breads = category("Bánh mì", "banh-mi").await;
    let strawberry = product(&cakes, "Bánh kem dâu", "BK-0142", 390_000).await;
    product(&breads, "Bánh mì bơ", "BM-0001", 25_000).await;

    let rows = app
        .get(format!("/admin/_relations/categories/{}/products/_rows", cakes.id))
        .acting_as(&admin)
        .await;
    rows.assert_ok();
    assert_eq!(keys(&rows.json()), vec![strawberry.id.to_string()]);

    let birthday = create!(Tag { name: "Sinh nhật" }).await.unwrap();
    let attach = app
        .post(format!("/admin/_relations/products/{}/tags/_attach", strawberry.id))
        .acting_as(&admin)
        .json(json!({ "id": birthday.id.to_string() }))
        .await;
    attach.assert_ok();
    assert_eq!(attach.json()["notification"]["title"], "Đã thêm nhãn");
    let tags = app
        .get(format!("/admin/_relations/products/{}/tags/_rows", strawberry.id))
        .acting_as(&admin)
        .await;
    assert_eq!(keys(&tags.json()), vec![birthday.id.to_string()]);

    app.post(format!("/admin/_relations/products/{}/tags/_detach", strawberry.id))
        .acting_as(&admin)
        .json(json!({ "ids": [birthday.id.to_string()] }))
        .await
        .assert_ok();
    assert!(strawberry.tags().query().get().await.unwrap().is_empty());
}
