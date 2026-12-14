//! Dashboard widgets: listed only for users who may see them, data through `_widgets/{id}` with the
//! same checks (`403`), table widgets through `query(user)` with only their columns, and a failing
//! widget is a plain `500` that leaves the others working.

mod common;

use common::{User, assert_schema, category, product, user};
use laravel::testing::prelude::*;
use serde_json::{Value, json};

async fn widget(app: &Application, user: &User, id: &str) -> laravel::testing::TestResponse {
    app.get(format!("/admin/_widgets/{id}"))
        .header("accept", "application/json")
        .acting_as(user)
        .await
}

async fn dashboard_ids(app: &Application, user: &User) -> Vec<String> {
    let response = app
        .get("/admin/_schema?page=")
        .header("accept", "application/json")
        .acting_as(user)
        .await;
    response.assert_ok();
    let body = response.json();
    assert_schema("Page", &body);
    body["widgets"]
        .as_array()
        .unwrap()
        .iter()
        .map(|widget| widget["id"].as_str().unwrap().to_owned())
        .collect()
}

#[laravel::test(app = common::create)]
async fn the_dashboard_lists_only_the_widgets_the_user_may_see(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    assert_eq!(
        dashboard_ids(&app, &admin).await,
        [
            "tong-quan",
            "chi-quan-tri",
            "hong",
            "chia-cho-khong",
            "tang-vo-cuc",
            "san-pham-moi",
            "danh-muc-moi"
        ]
    );
    assert_eq!(
        dashboard_ids(&app, &viewer).await,
        ["tong-quan", "hong", "san-pham-moi"]
    );
    let body = app
        .get("/admin/_schema?page=")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .json();
    assert_eq!(
        body["widgets"][5],
        json!({
            "type": "table", "id": "san-pham-moi", "title": "Sản phẩm mới", "span": "main", "resource": "products",
            "columns": [
                { "type": "text", "name": "name", "label": "Name", "description": "sku" },
                { "type": "text", "name": "category.name", "label": "Category" },
            ],
        })
    );
}

#[laravel::test(app = common::create)]
async fn stats_are_raw_numbers_with_badges(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    product("A", "A-1", &cakes, Some(&staff), true).await;
    product("B", "B-1", &cakes, Some(&staff), true).await;
    product("C", "C-1", &cakes, None, true).await;
    let response = widget(&app, &staff, "tong-quan").await;
    response.assert_ok();
    assert_schema("StatsData", &response.json());
    assert_eq!(
        response.json(),
        json!({ "stats": [
            { "label": "Sản phẩm", "value": 2, "format": "number", "icon": "cube",
              "badge": { "label": "+12,1%", "color": "success" } },
            { "label": "Tổng giá", "value": 200_000, "format": "money", "currency": "VND", "description": "mọi sản phẩm" },
        ] })
    );
    let admin = user("admin").await;
    let percent = widget(&app, &admin, "chi-quan-tri").await.json();
    assert_eq!(
        percent["stats"][0],
        json!({ "label": "Tỉ lệ", "value": 2.5, "format": "percent", "badge": { "label": "Cần xem", "color": "warning" } })
    );
}

#[laravel::test(app = common::create)]
async fn a_widget_the_user_may_not_see_is_403(app: Application) {
    let viewer = user("viewer").await;
    // `can_view` of the widget, then `view_any` of a table widget's resource.
    widget(&app, &viewer, "chi-quan-tri").await.assert_status(403);
    widget(&app, &viewer, "danh-muc-moi").await.assert_status(403);
    widget(&app, &viewer, "khong-co").await.assert_status(404);
    app.get("/admin/_widgets/tong-quan")
        .header("accept", "application/json")
        .await
        .assert_status(401);
}

#[laravel::test(app = common::create)]
async fn a_table_widget_shows_the_latest_rows_of_query_user(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    product("Cũ", "O-1", &cakes, Some(&staff), true).await;
    let second = product("Giữa", "M-1", &cakes, Some(&staff), false).await;
    let third = product("Mới", "N-1", &cakes, Some(&staff), true).await;
    product("Của người khác", "X-1", &cakes, None, true).await;
    let response = widget(&app, &staff, "san-pham-moi").await;
    response.assert_ok();
    let body = response.json();
    assert_schema("TableWidgetData", &body);
    assert_eq!(
        body["data"],
        json!([
            { "_key": third.id.to_string(), "_can": { "update": true, "delete": false },
              "name": "Mới", "sku": "N-1", "category.name": "Bánh kem" },
            { "_key": second.id.to_string(), "_can": { "update": true, "delete": true },
              "name": "Giữa", "sku": "M-1", "category.name": "Bánh kem" },
        ])
    );
}

#[laravel::test(app = common::create)]
async fn a_failing_widget_is_a_plain_500_and_the_others_still_load(app: Application) {
    let admin = user("admin").await;
    let failed = widget(&app, &admin, "hong").await;
    failed.assert_status(500);
    let body: Value = failed.json();
    assert_eq!(body["message"], "The widget could not be loaded.");
    // The test app runs in debug mode, which adds where the error came from; even so the SQL error
    // stays in the log.
    assert!(!failed.text().contains("bang_khong_co"), "{}", failed.text());
    widget(&app, &admin, "tong-quan").await.assert_ok();
}

#[laravel::test(app = common::create)]
async fn a_number_that_is_not_finite_fails_the_widget_and_an_infinite_trend_shows_no_badge(app: Application) {
    let admin = user("admin").await;
    let failed = widget(&app, &admin, "chia-cho-khong").await;
    failed.assert_status(500);
    assert_eq!(failed.json()["message"], "The widget could not be loaded.");
    let response = widget(&app, &admin, "tang-vo-cuc").await;
    response.assert_ok();
    assert_eq!(
        response.json(),
        json!({ "stats": [{ "label": "Đơn", "value": 3, "format": "number" }] })
    );
}
