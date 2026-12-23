//! Mục "Sổ ca": hai thẻ trong nhóm "Bán hàng", thẻ đầu là component React `shop.demo` của Shop.

mod support;

use app::models::{Order, OrderStatus};
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::json;
use support::{admin, assert_schema, shopper};

async fn order(code: &str, status: OrderStatus) {
    create!(Order {
        code,
        customer_id: None::<u64>,
        items_count: 1u32,
        total: 100_000,
        status,
        placed_at: laravel::now(),
    })
    .await
    .unwrap();
}

#[laravel::test]
async fn the_shift_log_is_one_menu_item_with_two_tabs(app: Application) {
    order("9101", OrderStatus::Ship).await;
    order("9102", OrderStatus::New).await;
    let boss = admin().await;
    let schema = async |page: &str| {
        let response = app
            .get(format!("/admin/_schema?page={page}"))
            .header("accept", "application/json")
            .acting_as(&boss)
            .await;
        response.assert_ok();
        assert_schema("Page", &response);
        response.json()
    };

    let note = schema("shift-note").await;
    assert_eq!(
        note["navigation"][1]["items"][3],
        json!({ "label": "Sổ ca", "page": "so-ca", "icon": "doc", "badge": 1 })
    );
    assert_eq!(
        note["cluster"],
        json!({
            "slug": "so-ca",
            "label": "Sổ ca",
            "icon": "doc",
            "layout": "tabs",
            "sections": [{ "items": [
                { "label": "Ghi chú ca", "page": "shift-note", "icon": "doc" },
                { "label": "Đơn đang giao", "page": "delivering", "icon": "clipboard", "badge": 1 },
            ]}]
        })
    );
    assert_eq!(note["blocks"][0]["type"], json!("app"));
    assert_eq!(note["blocks"][0]["component"], json!("shop.demo"));
    let text = note["blocks"][0]["props"]["note"].as_str().unwrap();
    assert!(text.starts_with(&boss.name), "{text}");

    assert_eq!(schema("delivering").await["cluster"], note["cluster"]);
    assert_eq!(schema("so-ca").await["cluster"], note["cluster"]);
    let rows = app
        .get("/admin/_pages/shift-note/_tables/delivering-orders")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    rows.assert_status(404);
    let rows = app
        .get("/admin/_pages/delivering/_tables/delivering-orders")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    rows.assert_ok();
    assert_eq!(rows.json()["total"], json!(1));

    app.get("/admin/_schema?page=shift-note")
        .header("accept", "application/json")
        .acting_as(&shopper().await)
        .await
        .assert_status(403);
}
