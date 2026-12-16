//! The profile page of a panel with `.profile(..)`: its `_schema`, changing the password, turning two-step
//! sign-in on and off, the session list, and `tinoleaf:reset-2fa`.

mod common;

use common::{TestRenderer, User, assert_schema, panel, user};
use data_encoding::BASE32_NOPAD;
use hmac::{Hmac, KeyInit, Mac};
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};
use sha1::Sha1;
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

const MAC_CHROME: &str =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const IPHONE_SAFARI: &str = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

fn shop() -> Panel<User> {
    panel()
        .staff_area()
        .environment_label("Thử nghiệm")
        .user_roles(|user: &User| (user.role == "admin").then(|| "Chủ cửa hàng".to_owned()))
        .profile(Profile::new().two_factor("Tiệm bánh Lá").sessions())
}

fn provider() -> TinoleafServiceProvider<TestRenderer> {
    TinoleafServiceProvider::<TestRenderer>::new().panel(shop)
}

fn create() -> Application {
    common::configure_with(provider()).create()
}

/// Sessions kept in the database, so that the profile page lists them.
fn create_with_database_sessions() -> Application {
    common::configure_with(provider())
        .with_envs([("SESSION_DRIVER", "database")])
        .create()
}

fn totp(secret: &str, step: i64) -> String {
    let key = BASE32_NOPAD.decode(secret.replace(' ', "").as_bytes()).unwrap();
    let mut mac = Hmac::<Sha1>::new_from_slice(&key).unwrap();
    mac.update(&u64::try_from(step).unwrap().to_be_bytes());
    let digest = mac.finalize().into_bytes();
    let offset = usize::from(digest[19] & 0x0f);
    let value = u32::from_be_bytes([
        digest[offset] & 0x7f,
        digest[offset + 1],
        digest[offset + 2],
        digest[offset + 3],
    ]);
    format!("{:06}", value % 1_000_000)
}

fn step_now() -> i64 {
    Timestamp::now().as_second().div_euclid(30)
}

async fn sign_in(app: &Application, user: &User, password: &str, agent: &str) -> TestResponse {
    let response = app
        .post("/admin/_login")
        .header("user-agent", agent)
        .json(json!({ "email": user.email, "password": password }))
        .await;
    response.assert_status(204);
    response
}

async fn post(app: &Application, after: &TestResponse, path: &str, body: Value) -> TestResponse {
    app.post(path)
        .header("user-agent", MAC_CHROME)
        .with_cookies_from(after)
        .json(body)
        .await
}

#[laravel::test(app = create)]
async fn the_profile_page_says_what_it_offers(app: Application) {
    let admin = user("admin").await;
    let signed = sign_in(&app, &admin, "password", MAC_CHROME).await;
    let page = app.get("/admin/_schema?page=profile").with_cookies_from(&signed).await;
    page.assert_status(200);
    let page = page.json();
    assert_schema("Page", &page);
    assert_eq!(page["page"]["kind"], "profile");
    assert_eq!(page["page"]["title"], "Hồ sơ và bảo mật");
    assert_eq!(page["panel"]["area"], "staff");
    assert_eq!(page["panel"]["environment_label"], "Thử nghiệm");
    assert_eq!(page["panel"]["has_profile"], true);
    assert_eq!(
        page["profile"],
        json!({
            "change_password": true,
            "password_min_length": 12,
            "two_factor": true,
            "two_factor_enabled": false,
            // The memory session driver keeps no list.
            "sessions": false,
        })
    );
}

#[laravel::test(app = create)]
async fn the_password_changes_after_the_current_one(app: Application) {
    let admin = user("admin").await;
    let signed = sign_in(&app, &admin, "password", MAC_CHROME).await;
    let path = "/admin/_profile/password";
    let new = "mat khau moi rat dai";
    for (body, field, message) in [
        (
            json!({ "current_password": "password", "password": "ngan", "password_confirmation": "ngan" }),
            "password",
            "Mật khẩu mới cần ít nhất 12 ký tự.",
        ),
        (
            json!({ "current_password": "password", "password": new, "password_confirmation": "khac" }),
            "password_confirmation",
            "Mật khẩu nhập lại không khớp.",
        ),
        (
            json!({ "current_password": "sai", "password": new, "password_confirmation": new }),
            "current_password",
            "Mật khẩu hiện tại không đúng.",
        ),
        (
            json!({ "password": new, "password_confirmation": new }),
            "current_password",
            "Nhập mật khẩu hiện tại.",
        ),
    ] {
        post(&app, &signed, path, body)
            .await
            .assert_status(422)
            .assert_json_path(&format!("errors.{field}.0"), message);
    }
    let changed = post(
        &app,
        &signed,
        path,
        json!({ "current_password": "password", "password": new, "password_confirmation": new }),
    )
    .await;
    changed.assert_status(204);
    assert_ne!(
        signed.cookie("laravel_session"),
        changed.cookie("laravel_session"),
        "the session gets a new id"
    );
    app.post("/admin/_logout").with_cookies_from(&changed).await;
    app.post("/admin/_login")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(422);
    sign_in(&app, &admin, new, MAC_CHROME).await;
}

#[laravel::test(app = create)]
async fn five_wrong_current_passwords_are_refused(app: Application) {
    let admin = user("admin").await;
    let signed = sign_in(&app, &admin, "password", MAC_CHROME).await;
    let wrong = json!({ "current_password": "sai" });
    for _ in 0..5 {
        post(&app, &signed, "/admin/_profile/2fa/setup", wrong.clone())
            .await
            .assert_status(422);
    }
    post(
        &app,
        &signed,
        "/admin/_profile/2fa/setup",
        json!({ "current_password": "password" }),
    )
    .await
    .assert_status(429);
}

#[laravel::test(app = create)]
async fn two_step_sign_in_turns_on_with_a_first_code_and_off_with_the_password(app: Application) {
    let admin = user("admin").await;
    let signed = sign_in(&app, &admin, "password", MAC_CHROME).await;
    let setup = post(
        &app,
        &signed,
        "/admin/_profile/2fa/setup",
        json!({ "current_password": "password" }),
    )
    .await;
    setup.assert_status(200);
    assert_schema("TwoFactorSetupResponse", &setup.json());
    let secret = setup.json()["secret"].as_str().unwrap().to_owned();

    // Not on before a code confirms it: the password alone still signs in.
    post(
        &app,
        &signed,
        "/admin/_profile/2fa/confirm",
        json!({ "code": "000000" }),
    )
    .await
    .assert_status(422);
    let confirmed = post(
        &app,
        &signed,
        "/admin/_profile/2fa/confirm",
        json!({ "code": totp(&secret, step_now()) }),
    )
    .await;
    confirmed.assert_status(200);
    assert_schema("RecoveryCodesResponse", &confirmed.json());
    let codes = confirmed.json()["recovery_codes"].clone();
    assert_eq!(codes.as_array().unwrap().len(), 8);

    let page = app.get("/admin/_schema?page=profile").with_cookies_from(&signed).await;
    assert_eq!(page.json()["profile"]["two_factor_enabled"], true);
    assert_eq!(page.json()["profile"]["recovery_codes_left"], 8);
    post(
        &app,
        &signed,
        "/admin/_profile/2fa/setup",
        json!({ "current_password": "password" }),
    )
    .await
    .assert_status(422)
    .assert_json_path("errors.code.0", "Xác thực hai bước đang bật. Tắt đi trước khi cài lại.");

    // New recovery codes replace the old ones.
    let fresh = post(
        &app,
        &signed,
        "/admin/_profile/2fa/recovery-codes",
        json!({ "current_password": "password" }),
    )
    .await;
    fresh.assert_status(200);
    assert_ne!(fresh.json()["recovery_codes"], codes);

    let challenge = app
        .post("/admin/_login")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await;
    challenge
        .assert_status(200)
        .assert_json(json!({ "two_factor_required": true }));
    app.post("/admin/_login/2fa")
        .with_cookies_from(&challenge)
        .json(json!({ "code": codes[0] }))
        .await
        .assert_status(422);
    app.post("/admin/_login/2fa")
        .with_cookies_from(&challenge)
        .json(json!({ "code": fresh.json()["recovery_codes"][0] }))
        .await
        .assert_status(204);

    app.delete("/admin/_profile/2fa")
        .with_cookies_from(&signed)
        .json(json!({ "current_password": "password" }))
        .await
        .assert_status(204);
    sign_in(&app, &admin, "password", MAC_CHROME).await;
}

#[laravel::test(app = create)]
async fn reset_2fa_turns_it_off_from_the_shell(app: Application) {
    let admin = user("admin").await;
    let signed = sign_in(&app, &admin, "password", MAC_CHROME).await;
    let setup = post(
        &app,
        &signed,
        "/admin/_profile/2fa/setup",
        json!({ "current_password": "password" }),
    )
    .await;
    let secret = setup.json()["secret"].as_str().unwrap().to_owned();
    post(
        &app,
        &signed,
        "/admin/_profile/2fa/confirm",
        json!({ "code": totp(&secret, step_now()) }),
    )
    .await
    .assert_status(200);

    app.command(&format!("tinoleaf:reset-2fa {}", admin.email))
        .await
        .assert_successful()
        .assert_error_output_contains("Đã tắt xác thực hai bước");
    sign_in(&app, &admin, "password", MAC_CHROME).await;
    app.command("tinoleaf:reset-2fa khong-co@example.com")
        .await
        .assert_failed();
}

#[laravel::test(app = create_with_database_sessions)]
async fn the_session_list_shows_devices_and_ends_the_others(app: Application) {
    let admin = user("admin").await;
    let phone = sign_in(&app, &admin, "password", IPHONE_SAFARI).await;
    let laptop = sign_in(&app, &admin, "password", MAC_CHROME).await;
    let list = app.get("/admin/_profile/sessions").with_cookies_from(&laptop).await;
    list.assert_status(200);
    let body = list.json();
    assert_schema("SessionsResponse", &body);
    let sessions = body["sessions"].as_array().unwrap();
    assert_eq!(sessions.len(), 2, "{body}");
    let current: Vec<&Value> = sessions.iter().filter(|item| item["current"] == true).collect();
    assert_eq!(current.len(), 1);
    assert_eq!(current[0]["device"], "Chrome trên macOS");
    assert!(sessions.iter().any(|item| item["device"] == "Safari trên iOS"));

    let ended = post(
        &app,
        &laptop,
        "/admin/_profile/sessions/revoke-others",
        json!({ "current_password": "password" }),
    )
    .await;
    ended.assert_status(204);
    app.get("/admin/_me")
        .header("accept", "application/json")
        .with_cookies_from(&phone)
        .await
        .assert_status(401);
    let after = app.get("/admin/_profile/sessions").with_cookies_from(&ended).await;
    assert_eq!(after.json()["sessions"].as_array().unwrap().len(), 1);
}

#[laravel::test(app = create)]
async fn the_account_menu_shows_the_roles_the_panel_gives(app: Application) {
    let admin = user("admin").await;
    let signed = sign_in(&app, &admin, "password", MAC_CHROME).await;
    let me = app
        .get("/admin/_me")
        .header("accept", "application/json")
        .with_cookies_from(&signed)
        .await;
    me.assert_status(200);
    assert_schema("Me", &me.json());
    assert_eq!(me.json()["roles"], "Chủ cửa hàng");
}

fn plain_profile() -> Panel<User> {
    panel().profile(Profile::new())
}

fn create_plain_profile() -> Application {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(plain_profile)).create()
}

#[laravel::test(app = create_plain_profile)]
async fn a_profile_without_two_step_sign_in_has_no_two_factor_endpoints(app: Application) {
    let admin = user("admin").await;
    let signed = sign_in(&app, &admin, "password", MAC_CHROME).await;
    // No `user_roles`: `_me` has no roles.
    let me = app
        .get("/admin/_me")
        .header("accept", "application/json")
        .with_cookies_from(&signed)
        .await;
    assert!(me.json().get("roles").is_none(), "{}", me.json());
    let password = json!({ "current_password": "password" });
    for path in [
        "/admin/_profile/2fa/setup",
        "/admin/_profile/2fa/recovery-codes",
        "/admin/_profile/sessions/revoke-others",
    ] {
        post(&app, &signed, path, password.clone()).await.assert_status(404);
    }
    post(
        &app,
        &signed,
        "/admin/_profile/2fa/confirm",
        json!({ "code": "123456" }),
    )
    .await
    .assert_status(404);
    app.delete("/admin/_profile/2fa")
        .with_cookies_from(&signed)
        .json(password)
        .await
        .assert_status(404);
    app.get("/admin/_profile/sessions")
        .with_cookies_from(&signed)
        .await
        .assert_status(404);
    // No panel offers it, so the sign-in asks no code.
    sign_in(&app, &admin, "password", MAC_CHROME).await;
}
