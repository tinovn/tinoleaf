//! `_options`: choices of a relationship `select`, for a form (`create`, or `update` of `record`) or a
//! list filter (`view_any`), through the related resource (`view_any`, `query(user)`).

mod common;

use common::{User, assert_schema, category, product, user};
use laravel::testing::prelude::*;
use serde_json::json;

async fn options(app: &Application, user: &User, query: &str) -> laravel::testing::TestResponse {
    app.get(format!("/admin/_options/products/category_id{query}"))
        .header("accept", "application/json")
        .acting_as(user)
        .await
}

#[laravel::test(app = common::create)]
async fn choices_are_sorted_titles_found_without_marks(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh ngọt").await;
    let creams = category("Bánh kem").await;
    category("Đồ uống").await;
    let response = options(&app, &staff, "?q=BANH").await;
    response.assert_ok();
    assert_schema("Options", &response.json());
    assert_eq!(
        response.json(),
        json!({ "data": [
            { "value": creams.id.to_string(), "label": "Bánh kem" },
            { "value": cakes.id.to_string(), "label": "Bánh ngọt" },
        ] })
    );
}

#[laravel::test(app = common::create)]
async fn at_most_50_choices(app: Application) {
    let admin = user("admin").await;
    for i in 0..55 {
        category(&format!("Danh mục {i:02}")).await;
    }
    assert_eq!(
        options(&app, &admin, "").await.json()["data"].as_array().unwrap().len(),
        50
    );
    options(&app, &admin, &format!("?q={}", "a".repeat(101)))
        .await
        .assert_status(422);
}

#[laravel::test(app = common::create)]
async fn the_related_resource_must_be_listable(app: Application) {
    // The viewer may list products (the filter) but not categories.
    let viewer = user("viewer").await;
    category("Bánh kem").await;
    options(&app, &viewer, "").await.assert_status(403);
    // Permissions come before the length of `q`.
    options(&app, &viewer, &format!("?q={}", "a".repeat(101)))
        .await
        .assert_status(403);
}

#[laravel::test(app = common::create)]
async fn a_record_must_be_in_query_user_and_editable(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let others = product("B", "B-1", &cakes, Some(&admin), true).await;
    let own = product("A", "A-1", &cakes, Some(&staff), true).await;
    options(&app, &staff, &format!("?record={}", others.id))
        .await
        .assert_status(404);
    options(&app, &staff, &format!("?record={}", own.id)).await.assert_ok();
    options(&app, &staff, "?record=999").await.assert_status(404);
}

#[laravel::test(app = common::create)]
async fn only_relationship_fields_and_filters_have_options(app: Application) {
    let admin = user("admin").await;
    for name in ["name", "visible", "nope"] {
        app.get(format!("/admin/_options/products/{name}"))
            .header("accept", "application/json")
            .acting_as(&admin)
            .await
            .assert_status(404);
    }
}
