//! The topbar search finds orders by code, products by name or SKU and customers by name or email, and
//! each hit opens the record's page.

mod support;

use app::models::{Customer, Order};
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::{admin, assert_schema, category, product, shopper};

async fn search(app: &Application, q: &str) -> Value {
    let admin = admin().await;
    let response = app.get(format!("/admin/_search?q={q}")).acting_as(&admin).await;
    response.assert_ok();
    assert_schema("GlobalSearchResponse", &response);
    response.json()
}

#[laravel::test]
async fn the_topbar_search_opens_orders_products_and_customers(app: Application) {
    let ngan = create!(Customer::factory() { name: "Nguyễn Kim Ngân", email: "ngan@example.vn" })
        .await
        .unwrap();
    let order = create!(Order::factory().paid() { code: "DH-24017", customer_id: Some(ngan.id) })
        .await
        .unwrap();
    let strawberry = product(
        &category("Bánh kem", "banh-kem").await,
        "Bánh kem dâu",
        "BK-0142",
        390_000,
    )
    .await;

    assert_eq!(
        search(&app, "dh-24017").await["hits"],
        json!([{
            "resource": "orders", "resource_label": "Đơn hàng", "icon": "clipboard", "key": order.id.to_string(),
            "title": "DH-24017", "subtitle": "Đã thanh toán", "href": format!("/admin/orders/{}", order.id),
        }])
    );
    // Products declare an infolist view page: a hit opens the view page.
    assert_eq!(
        search(&app, "bk-0142").await["hits"][0]["href"],
        format!("/admin/products/{}", strawberry.id)
    );
    let hits = search(&app, "kim%20ngan").await;
    assert_eq!(hits["hits"][0]["href"], format!("/admin/customers/{}", ngan.id));
    assert_eq!(hits["hits"][0]["subtitle"], "ngan@example.vn");
}

#[laravel::test]
async fn the_bar_shows_on_every_page_of_the_panel_only(app: Application) {
    let admin = admin().await;
    let page = app.get("/admin/_schema?page=orders").acting_as(&admin).await;
    page.assert_ok();
    assert_eq!(
        page.json()["global_search"],
        json!({ "placeholder": "Tìm đơn hàng, sản phẩm, khách hàng" })
    );
    app.get("/admin/_search?q=a")
        .acting_as(&shopper().await)
        .await
        .assert_status(403);
}
