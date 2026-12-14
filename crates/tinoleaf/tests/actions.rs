//! `bulk_delete`: 1–100 keys, all inside `query(user)`; deletes what the user may delete and says how
//! many. Other actions are `404` in 0.1.0.

mod common;

use common::{Product, User, assert_schema, category, product, user};
use laravel::testing::prelude::*;
use serde_json::json;

async fn bulk(app: &Application, user: &User, ids: &[&Product]) -> laravel::testing::TestResponse {
    let ids: Vec<String> = ids.iter().map(|product| product.id.to_string()).collect();
    app.post("/admin/_action/products/bulk_delete")
        .acting_as(user)
        .json(json!({ "ids": ids }))
        .await
}

#[laravel::test(app = common::create)]
async fn a_partial_delete_says_how_many(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let a = product("A", "A-1", &cakes, Some(&staff), false).await;
    let b = product("B", "B-1", &cakes, Some(&staff), false).await;
    let shown = product("C", "C-1", &cakes, Some(&staff), true).await;
    let response = bulk(&app, &staff, &[&a, &b, &shown]).await;
    response.assert_ok();
    assert_schema("ActionResult", &response.json());
    assert_eq!(
        response.json(),
        json!({ "notification": {
            "status": "warning", "title": "Đã xoá 2 trong 3 bản ghi", "body": "1 bản ghi không có quyền xoá."
        } })
    );
    let left = app
        .get("/admin/_rows/products")
        .header("accept", "application/json")
        .acting_as(&staff)
        .await
        .json();
    assert_eq!(left["total"], 1);
}

#[laravel::test(app = common::create)]
async fn a_full_delete_succeeds(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let a = product("A", "A-1", &cakes, None, true).await;
    let b = product("B", "B-1", &cakes, None, true).await;
    bulk(&app, &admin, &[&a, &b, &a]).await.assert_ok().assert_json_path(
        "notification",
        json!({ "status": "success", "title": "Đã xoá 2 bản ghi" }),
    );
}

#[laravel::test(app = common::create)]
async fn a_key_outside_query_user_is_404_and_nothing_is_deleted(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let own = product("A", "A-1", &cakes, Some(&staff), false).await;
    let others = product("B", "B-1", &cakes, None, false).await;
    bulk(&app, &staff, &[&own, &others]).await.assert_status(404);
    app.get(format!("/admin/_records/products/{}", own.id))
        .header("accept", "application/json")
        .acting_as(&staff)
        .await
        .assert_ok();
}

#[laravel::test(app = common::create)]
async fn a_failure_part_way_deletes_nothing(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let a = product("A", "A-1", &cakes, None, true).await;
    let b = product("B", "B-1", &cakes, None, true).await;
    let locked = product("C", "LOCKED-1", &cakes, None, true).await;
    bulk(&app, &admin, &[&a, &b, &locked]).await.assert_status(409);
    let left = app
        .get("/admin/_rows/products")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .json();
    assert_eq!(left["total"], 3);
}

#[laravel::test(app = common::create)]
async fn ids_must_be_1_to_100(app: Application) {
    let admin = user("admin").await;
    let too_many: Vec<String> = (1..=101).map(|id| id.to_string()).collect();
    for body in [json!({ "ids": [] }), json!({}), json!({ "ids": too_many })] {
        let response = app
            .post("/admin/_action/products/bulk_delete")
            .acting_as(&admin)
            .json(body)
            .await;
        response.assert_status(422);
        assert_schema("ValidationError", &response.json());
        assert_eq!(response.json()["errors"]["ids"][0], "Chọn từ 1 đến 100 bản ghi.");
    }
}

#[laravel::test(app = common::create)]
async fn other_actions_and_resources_the_user_may_not_list(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    app.post("/admin/_action/products/archive")
        .acting_as(&admin)
        .json(json!({ "ids": ["1"] }))
        .await
        .assert_status(404);
    app.post("/admin/_action/categories/bulk_delete")
        .acting_as(&viewer)
        .json(json!({ "ids": ["1"] }))
        .await
        .assert_status(403);
}
