//! Two-step sign-in: `_login` answers `200 {"two_factor_required":true}` for a user who turned it on, signs
//! no one in, and `_login/2fa` finishes with a code from the app or a recovery code
//! (`schema/v1/http-contract.md` §4).

mod common;

use common::{TestRenderer, User, assert_schema, panel, user};
use data_encoding::BASE32_NOPAD;
use hmac::{Hmac, KeyInit, Mac};
use laravel::db::{self, values};
use laravel::hash::{self, Password};
use laravel::model::update;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::json;
use sha1::Sha1;
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

const SECRET: &str = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const RECOVERY: &str = "7K3QD-M9XAB";

fn shop() -> Panel<User> {
    panel().profile(Profile::new().two_factor("Tiệm bánh Lá"))
}

/// A second panel without a profile page: the session it keeps opens the shop too.
fn warehouse() -> Panel<User> {
    Panel::make("warehouse").access(|_| true)
}

fn create() -> Application {
    common::configure_with(
        TinoleafServiceProvider::<TestRenderer>::new()
            .panel(shop)
            .panel(warehouse),
    )
    .create()
}

fn step_now() -> i64 {
    Timestamp::now().as_second().div_euclid(30)
}

fn code(step: i64) -> String {
    let key = BASE32_NOPAD.decode(SECRET.as_bytes()).unwrap();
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

/// Turns two-step sign-in on for `user`, as the profile page leaves it: the secret encrypted, one
/// recovery code kept as a hash.
async fn turn_on(user: &User) {
    let recovery = hash::make(&Password::from(RECOVERY)).await.unwrap();
    db::table("tinoleaf_two_factor")
        .insert(values! {
            user_id: user.id.to_string(),
            secret: laravel::crypt::encrypt_string(SECRET).unwrap(),
            recovery_codes: serde_json::to_string(&[recovery.as_str()]).unwrap(),
            last_step: 0_i64,
            confirmed_at: Timestamp::now(),
            created_at: Timestamp::now(),
            updated_at: Timestamp::now(),
        })
        .await
        .unwrap();
}

async fn password_step(app: &Application, panel: &str, user: &User) -> TestResponse {
    app.post(format!("/{panel}/_login"))
        .json(json!({ "email": user.email, "password": "password" }))
        .await
}

async fn code_step(app: &Application, panel: &str, after: &TestResponse, code: &str) -> TestResponse {
    app.post(format!("/{panel}/_login/2fa"))
        .with_cookies_from(after)
        .json(json!({ "code": code }))
        .await
}

#[laravel::test(app = create)]
async fn a_user_without_two_step_sign_in_signs_in_with_the_password(app: Application) {
    let admin = user("admin").await;
    password_step(&app, "admin", &admin)
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);
}

#[laravel::test(app = create)]
async fn the_password_alone_signs_no_one_in_and_the_code_finishes(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin).await;
    let challenge = password_step(&app, "admin", &admin).await;
    challenge.assert_status(200).assert_guest();
    challenge.assert_json(json!({ "two_factor_required": true }));
    assert_schema("LoginChallengeResponse", &challenge.json());
    challenge.assert_cookie_missing("remember_web");

    let done = code_step(&app, "admin", &challenge, &code(step_now())).await;
    done.assert_status(204).assert_authenticated_as(&admin);
    assert_ne!(
        challenge.cookie("laravel_session"),
        done.cookie("laravel_session"),
        "signing in gives a new session id"
    );
}

#[laravel::test(app = create)]
async fn a_code_is_accepted_once(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin).await;
    let now = step_now();
    let first = password_step(&app, "admin", &admin).await;
    code_step(&app, "admin", &first, &code(now)).await.assert_status(204);

    let again = password_step(&app, "admin", &admin).await;
    code_step(&app, "admin", &again, &code(now))
        .await
        .assert_status(422)
        .assert_json_path("errors.code.0", "Mã xác thực không đúng hoặc đã được dùng.")
        .assert_guest();
    // The next step's code still signs in.
    code_step(&app, "admin", &again, &code(now + 1))
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);
}

#[laravel::test(app = create)]
async fn five_wrong_codes_drop_the_sign_in(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin).await;
    let challenge = password_step(&app, "admin", &admin).await;
    let window: Vec<String> = (-1..=1).map(|delta| code(step_now() + delta)).collect();
    let wrong_codes = (0..).map(|n| format!("{n:06}")).filter(|wrong| !window.contains(wrong));
    for wrong in wrong_codes.take(5) {
        code_step(&app, "admin", &challenge, &wrong)
            .await
            .assert_status(422)
            .assert_guest();
    }
    code_step(&app, "admin", &challenge, &code(step_now()))
        .await
        .assert_status(429)
        .assert_guest();
}

#[laravel::test(app = create)]
async fn a_recovery_code_signs_in_once_in_any_case(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin).await;
    let first = password_step(&app, "admin", &admin).await;
    code_step(&app, "admin", &first, " 7k3qd m9xab ")
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);

    let again = password_step(&app, "admin", &admin).await;
    code_step(&app, "admin", &again, RECOVERY)
        .await
        .assert_status(422)
        .assert_guest();
}

#[laravel::test(app = create)]
async fn a_user_locked_between_the_steps_is_not_signed_in(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin).await;
    let challenge = password_step(&app, "admin", &admin).await;
    let mut locked = admin.clone();
    update!(locked { is_locked: true }).await.unwrap();
    code_step(&app, "admin", &challenge, &code(step_now()))
        .await
        .assert_status(422)
        .assert_json_path(
            "errors.code.0",
            "Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.",
        )
        .assert_guest();
}

#[laravel::test(app = create)]
async fn a_code_without_the_password_step_is_refused(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin).await;
    app.post("/admin/_login/2fa")
        .json(json!({ "code": code(step_now()) }))
        .await
        .assert_status(422)
        .assert_guest();
}

#[laravel::test(app = create)]
async fn every_panel_of_the_app_asks_for_the_code(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin).await;
    let challenge = password_step(&app, "warehouse", &admin).await;
    challenge.assert_status(200).assert_guest();
    code_step(&app, "warehouse", &challenge, &code(step_now()))
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);
}

#[laravel::test(app = create)]
async fn a_sixth_person_behind_one_address_can_type_their_code(app: Application) {
    for _ in 0..6 {
        let admin = user("admin").await;
        turn_on(&admin).await;
        let challenge = password_step(&app, "admin", &admin).await;
        code_step(&app, "admin", &challenge, &code(step_now()))
            .await
            .assert_status(204)
            .assert_authenticated_as(&admin);
    }
}
