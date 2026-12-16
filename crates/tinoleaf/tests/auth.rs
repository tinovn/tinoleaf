//! `_login`, `_logout`, `_me`: the order of `schema/v1/http-contract.md` §4. Every refusal looks the same,
//! keeps no session and sets no remember cookie; attempts are counted by account and IP, by IP, and by
//! account over every IP.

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
async fn the_email_is_trimmed_and_looked_up_as_typed(app: Application) {
    let admin = create!(User::factory() { role: "admin", email: "Minh.Anh@example.com" })
        .await
        .unwrap();
    login(&app, "  Minh.Anh@example.com  ", "password")
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);
}

#[laravel::test(app = common::create)]
async fn the_account_counter_ignores_case(app: Application) {
    let admin = create!(User::factory() { role: "admin", email: "Minh.Anh@example.com" })
        .await
        .unwrap();
    for typed in [
        "minh.anh@example.com",
        "MINH.ANH@EXAMPLE.COM",
        "Minh.Anh@example.com",
        " minh.ANH@example.com",
        "Minh.anh@Example.com",
    ] {
        login(&app, typed, "wrong password").await.assert_status(422);
    }
    login(&app, &admin.email, "password")
        .await
        .assert_status(429)
        .assert_guest();
}

#[laravel::test(app = common::create)]
async fn parallel_failures_cannot_pass_the_account_limit(app: Application) {
    let admin = user("admin").await;
    let attempt = || login(&app, &admin.email, "wrong password");
    let responses = tokio::join!(
        attempt(),
        attempt(),
        attempt(),
        attempt(),
        attempt(),
        attempt(),
        attempt(),
        attempt()
    );
    let statuses = [
        responses.0,
        responses.1,
        responses.2,
        responses.3,
        responses.4,
        responses.5,
        responses.6,
        responses.7,
    ]
    .map(|response| response.status().as_u16());
    assert_eq!(
        statuses.iter().filter(|status| **status == 422).count(),
        5,
        "{statuses:?}"
    );
    assert_eq!(
        statuses.iter().filter(|status| **status == 429).count(),
        3,
        "{statuses:?}"
    );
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
async fn spellings_of_one_email_share_one_account_counter(app: Application) {
    let admin = create!(User::factory() { role: "admin", email: "admin@example.com" })
        .await
        .expect("user");
    for email in [
        "ADMIN@EXAMPLE.COM",
        "\u{e1}dmin@example.com",
        "a\u{301}dmin@example.com",
        "\u{ff41}\u{ff44}\u{ff4d}\u{ff49}\u{ff4e}@example.com",
        "\u{1ea0}dmin@example.com",
    ] {
        login(&app, email, "wrong password").await.assert_status(422);
    }
    login(&app, &admin.email, "password")
        .await
        .assert_status(429)
        .assert_guest();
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

#[laravel::test(app = common::create)]
async fn someone_elsewhere_cannot_lock_an_account_out(app: Application) {
    let admin = user("admin").await;
    let attempt = |ip: [u8; 4], password: &str| {
        app.post("/admin/_login")
            .with_ip(ip)
            .json(json!({ "email": admin.email, "password": password }))
    };
    for _ in 0..5 {
        attempt([198, 51, 100, 7], "wrong password").await.assert_status(422);
    }
    attempt([198, 51, 100, 7], "password").await.assert_status(429);
    // The owner, from their own address, still signs in.
    attempt([203, 0, 113, 20], "password").await.assert_status(204);
}

#[laravel::test(app = common::create)]
async fn fifty_failures_of_an_account_from_anywhere_in_an_hour_get_429(app: Application) {
    let admin = user("admin").await;
    let attempt = |ip: [u8; 4], password: &str| {
        app.post("/admin/_login")
            .with_ip(ip)
            .json(json!({ "email": admin.email, "password": password }))
    };
    // Four from each address: under the limits by account and IP, and by IP.
    for i in 0..50u8 {
        attempt([198, 51, 100, i / 4], "wrong password")
            .await
            .assert_status(422);
    }
    attempt([203, 0, 113, 30], "password")
        .await
        .assert_status(429)
        .assert_guest();
}
