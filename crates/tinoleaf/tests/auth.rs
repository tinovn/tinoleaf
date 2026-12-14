//! `_login`, `_logout`, `_me`: the order of `schema/v1/http-contract.md` §4. Every refusal looks the same,
//! keeps no session and sets no remember cookie; attempts are counted by account and by IP.

mod common;

use common::{User, assert_schema, fixture, user};
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::json;

async fn login(app: &Application, email: &str, password: &str) -> laravel::testing::TestResponse {
    app.post("/admin/_login")
        .json(json!({ "email": email, "password": password }))
        .await
}

#[laravel::test(app = common::create)]
async fn a_panel_user_signs_in_with_a_new_session_and_no_remember_cookie(app: Application) {
    let admin = user("admin").await;
    let shell = app.get("/admin/login").await;
    let before = shell.cookie("laravel_session");
    let response = app
        .post("/admin/_login")
        .with_cookies_from(&shell)
        .json(json!({ "email": admin.email, "password": "password" }))
        .await;
    response.assert_status(204).assert_authenticated_as(&admin);
    let after = response.cookie("laravel_session");
    assert!(
        before.is_some() && after.is_some() && before != after,
        "the session id changes"
    );
    response.assert_cookie_missing("remember_web");
}

#[laravel::test(app = common::create)]
async fn remember_sets_the_remember_cookie(app: Application) {
    let admin = user("admin").await;
    app.post("/admin/_login")
        .json(json!({ "email": admin.email, "password": "password", "remember": true }))
        .await
        .assert_status(204)
        .assert_cookie_present("remember_web");
}

#[laravel::test(app = common::create)]
async fn the_email_is_trimmed_and_lowercased(app: Application) {
    let admin = user("admin").await;
    let typed = format!("  {}  ", admin.email.to_uppercase());
    login(&app, &typed, "password")
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);
}

#[laravel::test(app = common::create)]
async fn every_refusal_gives_the_same_422_and_keeps_no_session(app: Application) {
    let admin = user("admin").await;
    let customer = user("customer").await;
    let locked: User = create!(User::factory() { role: "admin", is_locked: true })
        .await
        .unwrap();
    let expected = fixture("validation-error.login");
    let refusals = [
        login(&app, &admin.email, "wrong password").await,
        login(&app, "nobody@example.com", "password").await,
        login(&app, &customer.email, "password").await,
        login(&app, &locked.email, "password").await,
    ];
    for response in &refusals {
        response
            .assert_status(422)
            .assert_guest()
            .assert_cookie_missing("remember_web");
        assert_eq!(response.json(), expected);
        assert_schema("ValidationError", &response.json());
        app.get("/admin/_me")
            .header("accept", "application/json")
            .with_cookies_from(response)
            .await
            .assert_status(401);
    }
}

#[laravel::test(app = common::create)]
async fn missing_fields_get_the_panel_language(app: Application) {
    app.post("/admin/_login")
        .json(json!({}))
        .await
        .assert_status(422)
        .assert_json_path("errors.email.0", "Nhập email.")
        .assert_json_path("errors.password.0", "Nhập mật khẩu.");
    app.post("/admin/_login")
        .json(json!({ "email": "a@example.com", "password": "" }))
        .await
        .assert_status(422)
        .assert_json_path("errors.password.0", "Nhập mật khẩu.")
        .assert_json_missing_path("errors.email");
}

#[laravel::test(app = common::create)]
async fn the_sixth_failure_of_an_account_is_429_without_checking_the_password(app: Application) {
    let admin = user("admin").await;
    for _ in 0..5 {
        login(&app, &admin.email, "wrong password").await.assert_status(422);
    }
    let response = login(&app, &admin.email, "password").await;
    response
        .assert_status(429)
        .assert_header_present("retry-after")
        .assert_guest();
    assert_schema("Error", &response.json());
}

#[laravel::test(app = common::create)]
async fn one_ip_trying_21_accounts_gets_429(app: Application) {
    for i in 0..20 {
        app.post("/admin/_login")
            .with_ip([203, 0, 113, 9])
            .json(json!({ "email": format!("nobody{i}@example.com"), "password": "nope" }))
            .await
            .assert_status(422);
    }
    app.post("/admin/_login")
        .with_ip([203, 0, 113, 9])
        .json(json!({ "email": "another@example.com", "password": "nope" }))
        .await
        .assert_status(429);
    // Another address is not blocked.
    app.post("/admin/_login")
        .with_ip([203, 0, 113, 10])
        .json(json!({ "email": "another@example.com", "password": "nope" }))
        .await
        .assert_status(422);
}

#[laravel::test(app = common::create)]
async fn a_success_clears_the_account_counter(app: Application) {
    let admin = user("admin").await;
    for _ in 0..4 {
        login(&app, &admin.email, "wrong password").await.assert_status(422);
    }
    login(&app, &admin.email, "password").await.assert_status(204);
    for _ in 0..5 {
        login(&app, &admin.email, "wrong password").await.assert_status(422);
    }
}

#[laravel::test(app = common::create)]
async fn me_describes_the_user(app: Application) {
    let admin = user("admin").await;
    let response = app
        .get("/admin/_me")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    response.assert_ok();
    assert_eq!(
        response.json(),
        json!({ "id": admin.id.to_string(), "name": admin.name, "email": admin.email })
    );
    assert_schema("Me", &response.json());
}

#[laravel::test(app = common::create)]
async fn logout_ends_the_session(app: Application) {
    let admin = user("admin").await;
    let signed_in = login(&app, &admin.email, "password").await;
    signed_in.assert_status(204);
    let out = app.post("/admin/_logout").with_cookies_from(&signed_in).await;
    out.assert_status(204).assert_guest();
    app.get("/admin/_me")
        .header("accept", "application/json")
        .with_cookies_from(&out)
        .await
        .assert_status(401);
    // A guest may call it too.
    app.post("/admin/_logout").await.assert_status(204);
}
