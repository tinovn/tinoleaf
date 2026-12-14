//! The panel gate on every endpoint but `_login`, `_logout` and the HTML shell: `401` for a guest, `403`
//! for a user without `access(..)`, CSRF from the framework.

mod common;

use common::{assert_schema, user};
use laravel::testing::prelude::*;

#[laravel::test(app = common::create)]
async fn a_guest_gets_401_json(app: Application) {
    for path in ["/admin/_me", "/admin/_schema?page=products"] {
        let response = app.get(path).header("accept", "application/json").await;
        response.assert_status(401);
        assert_schema("Error", &response.json());
    }
}

#[laravel::test(app = common::create)]
async fn a_user_without_panel_access_gets_403(app: Application) {
    let customer = user("customer").await;
    for path in ["/admin/_me", "/admin/_schema?page=products"] {
        app.get(path)
            .header("accept", "application/json")
            .acting_as(&customer)
            .await
            .assert_status(403)
            .assert_json_path("message", "Tài khoản này không được vào khu quản trị.");
    }
}

#[laravel::test(app = common::create)]
async fn a_cross_site_post_without_token_gets_the_csrf_403(app: Application) {
    let admin = user("admin").await;
    let response = app
        .post("/admin/_logout")
        .header("sec-fetch-site", "cross-site")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    response
        .assert_status(403)
        .assert_header("x-csrf-error", "token-mismatch");
    assert_schema("Error", &response.json());
}

#[laravel::test(app = common::create)]
async fn the_shell_needs_no_sign_in(app: Application) {
    app.get("/admin").await.assert_ok();
    app.get("/admin/products/12/edit").await.assert_ok();
}
