//! The Bếp & Kho panel at `/warehouse`: kitchen staff reach it and nothing in `/admin`; an admin reaches
//! both and can switch between them; staff see only orders to prepare, read-only, and change only stock.

mod support;

use app::models::{Order, OrderStatus, Product, User};
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::{admin, assert_security_headers, category, product, shopper};

async fn kitchen() -> User {
    create!(User::factory() { is_warehouse: true }).await.unwrap()
}

async fn order(code: &str, status: OrderStatus) -> Order {
    create!(Order {
        code,
        customer_id: None::<u64>,
        items_count: 2u32,
        total: 300_000i64,
        status,
        placed_at: laravel::now(),
    })
    .await
    .unwrap()
}

fn panel_ids(schema: &Value) -> Vec<(String, bool)> {
    schema["panels"]
        .as_array()
        .map(|panels| {
            panels
                .iter()
                .map(|panel| {
                    (
                        panel["id"].as_str().unwrap_or_default().to_owned(),
                        panel["current"].as_bool().unwrap_or(false),
                    )
                })
                .collect()
        })
        .unwrap_or_default()
}

#[laravel::test]
async fn kitchen_staff_reach_only_the_warehouse(app: Application) {
    let staff = kitchen().await;
    let schema = app
        .get("/warehouse/_schema?page=")
        .header("accept", "application/json")
        .acting_as(&staff)
        .await;
    schema.assert_ok();
    assert_security_headers(&schema);
    // One panel to open: no switcher.
    assert!(schema.json().get("panels").is_none(), "{}", schema.json());
    for path in ["/admin/_schema?page=", "/admin/_rows/orders", "/admin/_rows/products"] {
        app.get(path)
            .header("accept", "application/json")
            .acting_as(&staff)
            .await
            .assert_status(403);
    }
    let shopper = shopper().await;
    app.get("/warehouse/_schema?page=")
        .header("accept", "application/json")
        .acting_as(&shopper)
        .await
        .assert_status(403);
    app.get("/warehouse/_rows/orders")
        .header("accept", "application/json")
        .await
        .assert_status(401);
}

#[laravel::test]
async fn an_admin_switches_between_both_panels(app: Application) {
    let admin = admin().await;
    for (path, current) in [
        ("/admin/_schema?page=", "admin"),
        ("/warehouse/_schema?page=", "warehouse"),
    ] {
        let schema = app
            .get(path)
            .header("accept", "application/json")
            .acting_as(&admin)
            .await;
        schema.assert_ok();
        assert_eq!(
            panel_ids(&schema.json()),
            [
                ("admin".to_owned(), current == "admin"),
                ("warehouse".to_owned(), current == "warehouse")
            ]
        );
    }
}

#[laravel::test]
async fn staff_see_orders_to_prepare_and_cannot_change_them(app: Application) {
    let staff = kitchen().await;
    let waiting = order("DH-NEW-01", OrderStatus::New).await;
    let paid = order("DH-PAID-02", OrderStatus::Paid).await;
    let rows = app
        .get("/warehouse/_rows/orders")
        .header("accept", "application/json")
        .acting_as(&staff)
        .await;
    rows.assert_ok();
    let codes: Vec<String> = rows.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["code"].as_str().unwrap_or_default().to_owned())
        .collect();
    assert_eq!(codes, ["DH-NEW-01"], "{}", rows.json());

    // The view page opens; an order that is no longer waiting is outside the panel's query.
    app.get(format!("/warehouse/_schema?page=orders/{}", waiting.id))
        .header("accept", "application/json")
        .acting_as(&staff)
        .await
        .assert_ok();
    let record = format!("/warehouse/_records/orders/{}", waiting.id);
    app.get(format!("/warehouse/_schema?page=orders/{}", paid.id))
        .header("accept", "application/json")
        .acting_as(&staff)
        .await
        .assert_status(404);
    app.patch(&record)
        .acting_as(&staff)
        .json(json!({}))
        .await
        .assert_status(403);
    app.delete(&record).acting_as(&staff).await.assert_status(403);
    app.post("/warehouse/_records/orders")
        .acting_as(&staff)
        .json(json!({}))
        .await
        .assert_status(403);
    let waiting = Order::find(waiting.id).await.unwrap().unwrap();
    assert_eq!(waiting.status, OrderStatus::New);
}

#[laravel::test]
async fn staff_change_only_the_stock(app: Application) {
    let staff = kitchen().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let cake = product(&cakes, "Bánh kem dâu", "BK-0001", 390_000).await;
    let record = format!("/warehouse/_records/stock/{}", cake.id);

    app.patch(&record)
        .acting_as(&staff)
        .json(json!({ "stock": -1 }))
        .await
        .assert_status(422);
    app.patch(&record)
        .acting_as(&staff)
        .json(json!({ "stock": 12, "price": 1, "name": "Đổi tên" }))
        .await
        .assert_ok();
    let cake = Product::find(cake.id).await.unwrap().unwrap();
    assert_eq!(
        (cake.stock, cake.price, cake.name.as_str()),
        (12, 390_000, "Bánh kem dâu")
    );

    app.delete(&record).acting_as(&staff).await.assert_status(403);
    app.post("/warehouse/_records/stock")
        .acting_as(&staff)
        .json(json!({ "stock": 1 }))
        .await
        .assert_status(403);
}
