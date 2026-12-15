//! `_schema`: pages as schema v1, filtered by the user's permissions (hidden here, refused again by
//! every endpoint).

mod common;

use common::{assert_schema, category, product, user};
use laravel::testing::prelude::*;
use serde_json::{Value, json};

async fn page(app: &Application, user: &common::User, id: &str) -> laravel::testing::TestResponse {
    app.get(format!("/admin/_schema?page={id}"))
        .header("accept", "application/json")
        .acting_as(user)
        .await
}

fn menu(page: &Value) -> Value {
    page["navigation"].clone()
}

#[laravel::test(app = common::create)]
async fn the_admin_list_page_has_the_table_and_every_menu_item(app: Application) {
    let admin = user("admin").await;
    let response = page(&app, &admin, "products").await;
    response.assert_ok();
    let body = response.json();
    assert_schema("Page", &body);
    assert_eq!(
        body["page"],
        json!({
            "kind": "list", "title": "Sản phẩm",
            "resource": { "slug": "products", "label": "Sản phẩm", "singular_label": "sản phẩm" },
            "can": { "create": true, "update": true, "delete": true }
        })
    );
    assert_eq!(body["table"]["columns"][1]["name"], "category.name");
    assert_eq!(
        menu(&body),
        json!([
            { "items": [{ "label": "Tổng quan", "page": "", "icon": "gauge" }] },
            { "label": "Hàng hoá", "items": [
                { "label": "Sản phẩm", "page": "products", "icon": "cube", "badge": 7 },
                { "label": "Danh mục", "page": "categories", "icon": "tag" }
            ] }
        ])
    );
    assert_eq!(body["panel"], common::fixture("boot.shop")["panel"]);
}

#[laravel::test(app = common::create)]
async fn a_viewer_sees_only_what_it_may_do(app: Application) {
    let viewer = user("viewer").await;
    let response = page(&app, &viewer, "products").await;
    response.assert_ok();
    let body = response.json();
    assert_eq!(body["page"]["can"]["create"], false);
    assert_eq!(
        menu(&body)[1],
        json!({ "label": "Hàng hoá", "items": [{ "label": "Sản phẩm", "page": "products", "icon": "cube" }] })
    );
    page(&app, &viewer, "categories").await.assert_status(403);
    page(&app, &viewer, "categories/create").await.assert_status(403);
    page(&app, &viewer, "products/create").await.assert_status(403);
}

#[laravel::test(app = common::create)]
async fn the_edit_page_is_refused_to_a_user_who_may_not_change_the_record(app: Application) {
    let cakes = category("Bánh ngọt").await;
    let shown = product("Bánh bông lan", "BBL-01", &cakes, None, true).await;
    let key = shown.id;
    // A viewer may see the record but not change it: no edit page, so no form with a save button.
    let viewer = user("viewer").await;
    page(&app, &viewer, &format!("products/{key}/edit"))
        .await
        .assert_status(403);
    let admin = user("admin").await;
    let edit = page(&app, &admin, &format!("products/{key}/edit")).await;
    edit.assert_ok();
    assert_eq!(edit.json()["page"]["kind"], "edit");
    assert_eq!(edit.json()["page"]["can"]["update"], true);
}

#[laravel::test(app = common::create)]
async fn the_create_page_has_the_form(app: Application) {
    let admin = user("admin").await;
    let response = page(&app, &admin, "products/create").await;
    response.assert_ok();
    let body = response.json();
    assert_schema("Page", &body);
    assert_eq!(body["page"]["kind"], "create");
    assert_eq!(body["page"]["title"], "Thêm sản phẩm");
    assert_eq!(body["form"]["sections"][0]["fields"][0]["name"], "name");
    assert!(body.get("table").is_none());
}

#[laravel::test(app = common::create)]
async fn the_dashboard_and_unknown_pages(app: Application) {
    let admin = user("admin").await;
    let response = page(&app, &admin, "").await;
    response.assert_ok();
    assert_schema("Page", &response.json());
    assert_eq!(response.json()["page"]["kind"], "dashboard");
    for id in ["nope", "products/nope", "products/1/nope/x"] {
        page(&app, &admin, id).await.assert_status(404);
    }
}
