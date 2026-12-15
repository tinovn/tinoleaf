//! The view page: `GET _infolist/{resource}/{key}` and `_schema?page={resource}/{key}`. The record is read
//! like `_records` (`view_any`, then `query(user)`, then `view`); only the declared entries leave the server,
//! a relationship title only through the related resource, and a resource without an infolist has no view
//! page at all.

mod common;

use common::{User, assert_schema, category, product, user};
use laravel::testing::prelude::*;
use serde_json::{Value, json};

async fn get(app: &Application, user: Option<&User>, path: &str) -> laravel::testing::TestResponse {
    let request = app.get(path).header("accept", "application/json");
    match user {
        Some(user) => request.acting_as(user).await,
        None => request.await,
    }
}

fn data_keys(body: &Value) -> Vec<String> {
    let mut keys: Vec<String> = body["data"].as_object().expect("data").keys().cloned().collect();
    keys.sort();
    keys
}

#[laravel::test(app = common::create)]
async fn a_view_record_has_only_the_declared_entries(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let cake = product("Bánh kem dâu", "BK-01", &cakes, Some(&admin), true).await;
    let response = get(&app, Some(&admin), &format!("/admin/_infolist/products/{}", cake.id)).await;
    response.assert_ok();
    let body = response.json();
    assert_schema("InfolistRecord", &body);
    assert_eq!(body["key"], cake.id.to_string());
    // No `sku`, no `owner_id`, no timestamps: the form and the table have them, the infolist does not.
    let keys = data_keys(&body);
    assert!(
        !keys.iter().any(|k| k == "sku" || k == "owner_id" || k == "created_at"),
        "{keys:?}"
    );
    assert_eq!(body["data"]["name"], "Bánh kem dâu");
    assert!(
        body["data"]
            .as_object()
            .unwrap()
            .values()
            .any(|v| v == &json!("Bánh kem")),
        "the related title is there for an admin: {body}"
    );
    assert_eq!(body["can"]["update"], true);
}

#[laravel::test(app = common::create)]
async fn the_view_record_is_guarded_like_records(app: Application) {
    let viewer = user("viewer").await;
    let staff = user("staff").await;
    let customer = user("customer").await;
    let cakes = category("Bánh kem").await;
    let hidden = product("Đã ẩn", "H-1", &cakes, None, false).await;
    let shown = product("Đang bán", "S-1", &cakes, None, true).await;
    let path = |id: u64| format!("/admin/_infolist/products/{id}");
    get(&app, None, &path(shown.id)).await.assert_status(401);
    get(&app, Some(&customer), &path(shown.id)).await.assert_status(403);
    // In query(user) but not viewable: 403. Outside the staff's query(user), or no such key: 404.
    get(&app, Some(&viewer), &path(hidden.id)).await.assert_status(403);
    get(&app, Some(&staff), &path(shown.id)).await.assert_status(404);
    get(&app, Some(&viewer), "/admin/_infolist/products/999")
        .await
        .assert_status(404);
    // The viewer may view the shown product but may not list categories: no category title for them.
    let response = get(&app, Some(&viewer), &path(shown.id)).await;
    response.assert_ok();
    let body = response.json();
    assert!(
        !body["data"]
            .as_object()
            .unwrap()
            .values()
            .any(|v| v == &json!("Bánh kem")),
        "a related title the viewer may not list must not leak: {body}"
    );
    assert_eq!(body["can"], json!({ "update": false, "delete": false }));
}

#[laravel::test(app = common::create)]
async fn a_resource_without_an_infolist_has_no_view_page(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    get(&app, Some(&admin), &format!("/admin/_infolist/categories/{}", cakes.id))
        .await
        .assert_status(404);
    get(
        &app,
        Some(&admin),
        &format!("/admin/_schema?page=categories/{}", cakes.id),
    )
    .await
    .assert_status(404);
}

#[laravel::test(app = common::create)]
async fn the_view_page_schema_follows_the_same_rules(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let hidden = product("Đã ẩn", "H-1", &cakes, None, false).await;
    let shown = product("Đang bán", "S-1", &cakes, None, true).await;
    let response = get(
        &app,
        Some(&admin),
        &format!("/admin/_schema?page=products/{}", shown.id),
    )
    .await;
    response.assert_ok();
    let body = response.json();
    assert_schema("Page", &body);
    assert_eq!(body["page"]["kind"], "view");
    assert_eq!(body["page"]["record_key"], shown.id.to_string());
    assert_eq!(body["page"]["title"], "Đang bán");
    assert!(
        body["infolist"]["sections"].as_array().is_some_and(|s| !s.is_empty()),
        "{body}"
    );
    get(
        &app,
        Some(&viewer),
        &format!("/admin/_schema?page=products/{}", hidden.id),
    )
    .await
    .assert_status(403);
    get(
        &app,
        Some(&staff),
        &format!("/admin/_schema?page=products/{}", shown.id),
    )
    .await
    .assert_status(404);
}
