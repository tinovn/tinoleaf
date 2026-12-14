//! `_records` and the edit page: a record is loaded through `query(user)` (`404` outside it), and
//! permissions come before validation (`403`, never a `422`, for a user who may not write).

mod common;

use common::{Product, User, assert_schema, category, product, user};
use laravel::testing::prelude::*;
use serde_json::{Value, json};

fn path(product: &Product) -> String {
    format!("/admin/_records/products/{}", product.id)
}

async fn get(app: &Application, user: &User, path: &str) -> laravel::testing::TestResponse {
    app.get(path).header("accept", "application/json").acting_as(user).await
}

fn input(name: &str, sku: &str, category_id: u64) -> Value {
    json!({ "name": name, "sku": sku, "category_id": category_id.to_string(), "price": 390_000, "visible": true })
}

#[laravel::test(app = common::create)]
async fn a_record_has_only_the_form_fields_and_related_titles(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let cake = product("Bánh kem dâu", "BK-01", &cakes, Some(&admin), true).await;
    let response = get(&app, &admin, &path(&cake)).await;
    response.assert_ok();
    assert_schema("Record", &response.json());
    assert_eq!(
        response.json(),
        json!({
            "key": cake.id.to_string(),
            "data": {
                "name": "Bánh kem dâu", "sku": "BK-01", "category_id": cakes.id.to_string(),
                "price": 100_000, "visible": true,
            },
            "labels": { "category_id": "Bánh kem" },
            "can": { "update": true, "delete": true },
        })
    );
}

#[laravel::test(app = common::create)]
async fn reading_needs_view_and_query_user(app: Application) {
    let viewer = user("viewer").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let hidden = product("Đã ẩn", "H-1", &cakes, None, false).await;
    let shown = product("Đang bán", "S-1", &cakes, None, true).await;
    get(&app, &viewer, &path(&hidden)).await.assert_status(403);
    let response = get(&app, &viewer, &path(&shown)).await;
    response
        .assert_ok()
        .assert_json_path("can", json!({ "update": false, "delete": false }));
    // Outside the staff's query(user), and keys that name no record: 404 alike.
    get(&app, &staff, &path(&shown)).await.assert_status(404);
    for key in ["999", "abc", "01", &format!("{}.0", shown.id)] {
        get(&app, &viewer, &format!("/admin/_records/products/{key}"))
            .await
            .assert_status(404);
    }
}

#[laravel::test(app = common::create)]
async fn creating_checks_permission_before_validation(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    product("Bánh kem dâu", "BK-01", &cakes, None, true).await;
    // A viewer sending a taken SKU gets 403, not the `unique` error.
    let refused = app
        .post("/admin/_records/products")
        .acting_as(&viewer)
        .json(input("Mới", "BK-01", cakes.id))
        .await;
    refused.assert_status(403);
    assert_schema("Error", &refused.json());

    let taken = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(input("Mới", "BK-01", cakes.id))
        .await;
    taken.assert_status(422);
    assert_schema("ValidationError", &taken.json());
    assert_eq!(taken.json()["errors"]["sku"][0], "Mã sản phẩm đã có.");
    let nameless = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(input("", "BK-02", cakes.id))
        .await;
    nameless.assert_status(422);
    assert_eq!(nameless.json()["errors"]["name"][0], "Nhập tên sản phẩm.");

    let created = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(input("Bánh mì", "BM-01", cakes.id))
        .await;
    created.assert_status(201);
    assert_schema("Saved", &created.json());
    let key = created.json()["key"].as_str().unwrap().to_owned();
    get(&app, &admin, &format!("/admin/_records/products/{key}"))
        .await
        .assert_ok()
        .assert_json_path("data.name", "Bánh mì");
}

#[laravel::test(app = common::create)]
async fn updating_keeps_its_own_sku_and_omitted_fields(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let cake = product("Bánh kem dâu", "BK-01", &cakes, None, true).await;
    product("Bánh mì", "BM-01", &cakes, None, true).await;
    let same = app
        .patch(path(&cake))
        .acting_as(&admin)
        .json(json!({ "name": "Bánh kem dâu lớn", "sku": "BK-01" }))
        .await;
    same.assert_ok();
    assert_schema("Saved", &same.json());
    let record = get(&app, &admin, &path(&cake)).await.json();
    assert_eq!(record["data"]["name"], "Bánh kem dâu lớn");
    assert_eq!(record["data"]["price"], 100_000);
    let taken = app
        .patch(path(&cake))
        .acting_as(&admin)
        .json(json!({ "sku": "BM-01" }))
        .await;
    taken.assert_status(422);
    assert_eq!(taken.json()["errors"]["sku"][0], "Mã sản phẩm đã có.");
}

#[laravel::test(app = common::create)]
async fn updating_needs_update_and_query_user(app: Application) {
    let viewer = user("viewer").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let cake = product("Bánh kem dâu", "BK-01", &cakes, None, true).await;
    product("Bánh mì", "BM-01", &cakes, None, true).await;
    app.patch(path(&cake))
        .acting_as(&viewer)
        .json(json!({ "sku": "BM-01" }))
        .await
        .assert_status(403);
    app.patch(path(&cake))
        .acting_as(&staff)
        .json(json!({ "name": "Đổi" }))
        .await
        .assert_status(404);
}

#[laravel::test(app = common::create)]
async fn deleting_needs_delete_and_query_user(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let others = product("Của người khác", "O-1", &cakes, None, false).await;
    let shown = product("Đang bán", "S-1", &cakes, Some(&staff), true).await;
    let hidden = product("Đã ẩn", "H-1", &cakes, Some(&staff), false).await;
    app.delete(path(&others)).acting_as(&staff).await.assert_status(404);
    app.delete(path(&shown)).acting_as(&staff).await.assert_status(403);
    app.delete(path(&hidden)).acting_as(&staff).await.assert_status(204);
    get(&app, &admin, &path(&hidden)).await.assert_status(404);
    get(&app, &admin, &path(&shown)).await.assert_ok();
}

#[laravel::test(app = common::create)]
async fn the_edit_page_loads_the_record_through_query_user(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let cake = product("Bánh kem dâu", "BK-01", &cakes, None, true).await;
    let hidden = product("Đã ẩn", "H-1", &cakes, None, false).await;
    let page = |user: &User, product: &Product| {
        app.get(format!("/admin/_schema?page=products/{}/edit", product.id))
            .header("accept", "application/json")
            .acting_as(user)
    };
    let response = page(&admin, &cake).await;
    response.assert_ok();
    let body = response.json();
    assert_schema("Page", &body);
    assert_eq!(
        body["page"],
        json!({
            "kind": "edit", "title": "Bánh kem dâu", "record_key": cake.id.to_string(),
            "resource": { "slug": "products", "label": "Sản phẩm", "singular_label": "sản phẩm" },
            "can": { "create": false, "update": true, "delete": true }
        })
    );
    assert_eq!(body["form"]["sections"][0]["fields"][1]["name"], "sku");
    page(&viewer, &hidden).await.assert_status(403);
    page(&staff, &cake).await.assert_status(404);
}

#[laravel::test(app = common::create)]
async fn a_write_stays_inside_what_the_user_may_see(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let internal = category("Nội bộ").await;
    let own = product("Bánh của tôi", "OWN-1", &cakes, Some(&staff), true).await;

    // A category the staff may not list (`_options` never offers it): 422 on the field, nothing written.
    let refused = app
        .post("/admin/_records/products")
        .acting_as(&staff)
        .json(input("Mới", "NEW-1", internal.id))
        .await;
    refused.assert_status(422);
    assert_schema("ValidationError", &refused.json());
    assert_eq!(
        refused.json()["errors"]["category_id"][0],
        "Lựa chọn này không có trong danh sách."
    );
    app.patch(path(&own))
        .acting_as(&staff)
        .json(json!({ "category_id": internal.id.to_string() }))
        .await
        .assert_status(422);
    app.patch(path(&own))
        .acting_as(&staff)
        .json(json!({ "name": "Bánh đổi tên", "category_id": cakes.id.to_string() }))
        .await
        .assert_ok();

    // A new product has no owner, so it would land outside the staff's query(user): 403, rolled back.
    app.post("/admin/_records/products")
        .acting_as(&staff)
        .json(input("Mới", "NEW-2", cakes.id))
        .await
        .assert_status(403);
    app.assert_database_missing("products", json!({ "sku": "NEW-2" })).await;

    // The admin lists every category.
    app.post("/admin/_records/products")
        .acting_as(&user("admin").await)
        .json(input("Mới", "NEW-3", internal.id))
        .await
        .assert_status(201);
}

#[laravel::test(app = common::create)]
async fn a_user_who_may_not_list_learns_no_keys(app: Application) {
    // The viewer may not list categories: the same 403 whether the key exists or not.
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    for key in [cakes.id.to_string(), "999".to_owned()] {
        get(&app, &viewer, &format!("/admin/_records/categories/{key}"))
            .await
            .assert_status(403);
    }
}
