//! Who reaches the panel: a guest gets 401, a shopper 403 (and the same 422 as a wrong password when
//! signing in), an admin gets in. Every answer carries the security headers.

mod support;

use laravel::testing::prelude::*;
use serde_json::json;
use support::{admin, assert_schema, assert_security_headers, category, product, shopper};

/// Every GET endpoint of the panel, for the catalog.
const READS: [&str; 10] = [
    "/admin/_me",
    "/admin/_schema?page=",
    "/admin/_widgets/so-lieu",
    "/admin/_widgets/revenue-chart",
    "/admin/_widgets/don-moi",
    "/admin/_widgets/don-cho-xac-nhan",
    "/admin/_schema?page=products",
    "/admin/_rows/products",
    "/admin/_rows/categories",
    "/admin/_options/products/category_id",
];

#[laravel::test]
async fn a_guest_gets_401_everywhere(app: Application) {
    let cakes = category("Bánh kem", "banh-kem").await;
    let cake = product(&cakes, "Bánh kem dâu", "BK-0001", 390_000).await;
    let record = format!("/admin/_records/products/{}", cake.id);
    for path in READS.iter().copied().chain([record.as_str()]) {
        let response = app.get(path).header("accept", "application/json").await;
        response.assert_status(401);
        assert_schema("Error", &response);
        assert_security_headers(&response);
    }
    let response = app
        .post("/admin/_records/products")
        .json(json!({ "name": "Mới", "sku": "BK-0002", "price": 1000, "category_id": cakes.id }))
        .await;
    response.assert_status(401);
    assert_security_headers(&response);
}

#[laravel::test]
async fn a_shopper_gets_403_everywhere(app: Application) {
    let shopper = shopper().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let cake = product(&cakes, "Bánh kem dâu", "BK-0001", 390_000).await;
    let record = format!("/admin/_records/products/{}", cake.id);
    for path in READS.iter().copied().chain([record.as_str()]) {
        let response = app
            .get(path)
            .header("accept", "application/json")
            .acting_as(&shopper)
            .await;
        response.assert_status(403);
        assert_schema("Error", &response);
        assert_security_headers(&response);
    }
    // Permission comes before validation: an empty body gets 403, not 422.
    app.post("/admin/_records/products")
        .acting_as(&shopper)
        .json(json!({}))
        .await
        .assert_status(403);
    app.delete(&record).acting_as(&shopper).await.assert_status(403);
}

#[laravel::test]
async fn signing_in_refuses_a_shopper_like_a_wrong_password(app: Application) {
    let shopper = shopper().await;
    let admin = admin().await;
    let refused = app
        .post("/admin/_login")
        .json(json!({ "email": shopper.email, "password": "password" }))
        .await;
    refused.assert_status(422).assert_guest();
    assert_schema("ValidationError", &refused);
    let wrong = app
        .post("/admin/_login")
        .json(json!({ "email": admin.email, "password": "not the password" }))
        .await;
    wrong.assert_status(422);
    assert_eq!(refused.json(), wrong.json());

    let signed_in = app
        .post("/admin/_login")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await;
    signed_in.assert_status(204).assert_authenticated_as(&admin);
    assert_security_headers(&signed_in);
}

#[laravel::test]
async fn an_admin_reads_every_endpoint(app: Application) {
    let admin = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let cake = product(&cakes, "Bánh kem dâu", "BK-0001", 390_000).await;
    for (path, definition) in [
        ("/admin/_me", "Me"),
        ("/admin/_schema?page=", "Page"),
        ("/admin/_schema?page=products", "Page"),
        ("/admin/_schema?page=categories", "Page"),
        ("/admin/_rows/products", "Rows"),
        ("/admin/_rows/categories", "Rows"),
        ("/admin/_options/products/category_id", "Options"),
        ("/admin/_schema?page=orders", "Page"),
        ("/admin/_schema?page=customers", "Page"),
        ("/admin/_rows/orders", "Rows"),
        ("/admin/_rows/customers", "Rows"),
        ("/admin/_options/orders/customer_id", "Options"),
        ("/admin/_widgets/so-lieu", "StatsData"),
        ("/admin/_widgets/revenue-chart", "ChartWidgetData"),
        ("/admin/_widgets/don-moi", "TableWidgetData"),
        ("/admin/_widgets/don-cho-xac-nhan", "TableWidgetData"),
    ] {
        let response = app
            .get(path)
            .header("accept", "application/json")
            .acting_as(&admin)
            .await;
        assert_eq!(response.status().as_u16(), 200, "{path}");
        assert_schema(definition, &response);
        assert_security_headers(&response);
    }
    let record = app
        .get(format!("/admin/_records/products/{}", cake.id))
        .acting_as(&admin)
        .await;
    record.assert_status(200);
    assert_schema("Record", &record);
}

#[laravel::test]
async fn the_starter_pages_still_work(app: Application) {
    // Tinoleaf leaves the app alone: the Inertia welcome page and the API answer as before.
    app.get("/").await.assert_ok();
    app.get("/api/version").await.assert_ok();
}
