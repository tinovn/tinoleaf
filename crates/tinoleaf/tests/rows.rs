//! `_rows`: one page of rows, through `query(user)`, with only the declared columns. Sort, filters and
//! search accept only what the table declares.

mod common;

use common::{User, assert_schema, category, product, user};
use laravel::testing::prelude::*;
use serde_json::{Value, json};

async fn rows(app: &Application, user: &User, query: &str) -> laravel::testing::TestResponse {
    app.get(format!("/admin/_rows/products{query}"))
        .header("accept", "application/json")
        .acting_as(user)
        .await
}

fn keys(body: &Value) -> Vec<String> {
    body["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["_key"].as_str().unwrap().to_owned())
        .collect()
}

fn sorted_keys(object: &Value) -> Vec<&str> {
    let mut keys: Vec<&str> = object.as_object().unwrap().keys().map(String::as_str).collect();
    keys.sort_unstable();
    keys
}

#[laravel::test(app = common::create)]
async fn a_page_has_the_framework_paginator_keys_and_only_declared_columns(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let first = product("Bánh kem dâu", "BK-01", &cakes, None, true).await;
    let response = rows(&app, &admin, "").await;
    response.assert_ok();
    let body = response.json();
    assert_schema("Rows", &body);
    assert_eq!(
        sorted_keys(&body),
        [
            "current_page",
            "data",
            "first_page_url",
            "from",
            "last_page",
            "last_page_url",
            "links",
            "next_page_url",
            "path",
            "per_page",
            "prev_page_url",
            "to",
            "total",
        ]
    );
    assert_eq!(
        body["data"][0],
        json!({
            "_key": first.id.to_string(),
            "_can": { "update": true, "delete": true },
            "name": "Bánh kem dâu",
            "category.name": "Bánh kem",
            "sku": "BK-01",
            "price": 100_000,
            "visible": true,
        })
    );
}

#[laravel::test(app = common::create)]
async fn rows_sort_by_key_descending_by_default_and_by_a_sortable_column(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let a = product("A", "A-1", &cakes, None, true).await;
    let b = product("B", "B-1", &cakes, None, true).await;
    let c = product("C", "C-1", &cakes, None, true).await;
    let [a, b, c] = [a.id, b.id, c.id].map(|id| id.to_string());
    assert_eq!(
        keys(&rows(&app, &admin, "").await.json()),
        [c.as_str(), b.as_str(), a.as_str()]
    );
    assert_eq!(
        keys(&rows(&app, &admin, "?sort=name").await.json()),
        [a.as_str(), b.as_str(), c.as_str()]
    );
    assert_eq!(
        keys(&rows(&app, &admin, "?sort=name&dir=desc").await.json()),
        [c.as_str(), b.as_str(), a.as_str()]
    );
}

#[laravel::test(app = common::create)]
async fn only_declared_sorts_and_filters_are_accepted(app: Application) {
    let admin = user("admin").await;
    for (query, field) in [
        ("?sort=owner_id", "sort"),
        ("?sort=category.name", "sort"),
        ("?sort=sku", "sort"),
        ("?sort=name&dir=up", "dir"),
        ("?filter[owner_id]=1", "filter.owner_id"),
        ("?filter[visible]=maybe", "filter.visible"),
        ("?filter[category_id]=abc", "filter.category_id"),
        ("?filter[visible][a]=1", "filter.visible"),
    ] {
        let response = rows(&app, &admin, query).await;
        response.assert_status(422);
        assert_schema("ValidationError", &response.json());
        assert!(
            response.json()["errors"].get(field).is_some(),
            "{query}: {}",
            response.json()
        );
    }
}

#[laravel::test(app = common::create)]
async fn filters_narrow_the_rows(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let drinks = category("Đồ uống").await;
    let cake = product("Bánh kem dâu", "BK-01", &cakes, None, true).await;
    let tea = product("Trà đào", "TD-01", &drinks, None, false).await;
    let by_category = rows(&app, &admin, &format!("?filter[category_id]={}", drinks.id))
        .await
        .json();
    assert_eq!(keys(&by_category), [tea.id.to_string()]);
    assert_eq!(
        keys(&rows(&app, &admin, "?filter[visible]=true").await.json()),
        [cake.id.to_string()]
    );
    assert_eq!(keys(&rows(&app, &admin, "?filter[visible]=").await.json()).len(), 2);
    // A blank filter beside a set one: the set one still applies.
    let mixed = rows(&app, &admin, "?filter[category_id]=&filter[visible]=true")
        .await
        .json();
    assert_eq!(keys(&mixed), [cake.id.to_string()]);
}

#[laravel::test(app = common::create)]
async fn equal_values_keep_one_order_by_key(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let ids: Vec<String> = [
        product("A", "A-1", &cakes, None, true).await,
        product("B", "B-1", &cakes, None, true).await,
        product("C", "C-1", &cakes, None, true).await,
    ]
    .iter()
    .map(|product| product.id.to_string())
    .collect();
    assert_eq!(keys(&rows(&app, &admin, "?sort=price").await.json()), ids);
    let mut descending = ids.clone();
    descending.reverse();
    assert_eq!(
        keys(&rows(&app, &admin, "?sort=price&dir=desc").await.json()),
        descending
    );
}

#[laravel::test(app = common::create)]
async fn the_default_sort_may_use_a_column_the_table_does_not_show(app: Application) {
    let admin = user("admin").await;
    let ids: Vec<String> = [category("A").await, category("B").await, category("C").await]
        .iter()
        .map(|category| category.id.to_string())
        .collect();
    let body = app
        .get("/admin/_rows/categories")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .json();
    assert_eq!(keys(&body), ids);
}

#[laravel::test(app = common::create)]
async fn per_page_takes_only_the_allowed_sizes(app: Application) {
    let admin = user("admin").await;
    assert_eq!(rows(&app, &admin, "?per_page=10").await.json()["per_page"], 10);
    assert_eq!(rows(&app, &admin, "?per_page=7").await.json()["per_page"], 25);
    assert_eq!(rows(&app, &admin, "").await.json()["per_page"], 25);
}

#[laravel::test(app = common::create)]
async fn rows_come_through_query_user_with_permissions_per_row(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    product("Của quản trị", "AD-01", &cakes, Some(&admin), true).await;
    let shown = product("Đang bán", "ST-01", &cakes, Some(&staff), true).await;
    let hidden = product("Đã ẩn", "ST-02", &cakes, Some(&staff), false).await;
    let body = rows(&app, &staff, "").await.json();
    assert_eq!(keys(&body), [hidden.id.to_string(), shown.id.to_string()]);
    assert_eq!(body["total"], 2);
    assert_eq!(body["data"][0]["_can"], json!({ "update": true, "delete": true }));
    assert_eq!(body["data"][1]["_can"], json!({ "update": true, "delete": false }));
}

#[laravel::test(app = common::create)]
async fn related_titles_need_the_related_resource(app: Application) {
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    product("Bánh kem dâu", "BK-01", &cakes, None, true).await;
    let body = rows(&app, &viewer, "").await.json();
    assert_eq!(body["data"][0]["category.name"], Value::Null);
    assert_eq!(body["data"][0]["_can"], json!({ "update": false, "delete": false }));
}

#[laravel::test(app = common::create)]
async fn a_resource_the_user_may_not_list_is_403_and_an_unknown_one_404(app: Application) {
    let viewer = user("viewer").await;
    let customer = user("customer").await;
    app.get("/admin/_rows/categories")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(403);
    rows(&app, &customer, "").await.assert_status(403);
    app.get("/admin/_rows/nope")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(404);
    app.get("/admin/_rows/products")
        .header("accept", "application/json")
        .await
        .assert_status(401);
}
