//! "Forgot password?": `_forgot-password` answers the same for every email and sends a link built from
//! `APP_URL`; `_reset-password` takes a token once, ends the user's sessions and signs nobody in
//! (`schema/v1/http-contract.md` §4).

mod common;

use common::{TestRenderer, User, assert_schema, panel, user};
use laravel::db::{self, col, values};
use laravel::hash::{self, Password};
use laravel::mail::{self, MailFake, Message};
use laravel::model::{create, update};
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

const APP_URL: &str = "https://shop.example.test";
const NEW_PASSWORD: &str = "mat khau moi rat dai";

fn shop() -> Panel<User> {
    panel()
        .profile(Profile::new().two_factor("Tiệm bánh Lá"))
        .password_reset(PasswordReset::make().ttl_minutes(30))
}

fn configure() -> laravel::foundation::ApplicationBuilder {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(shop)).with_envs([("APP_URL", APP_URL)])
}

fn create() -> Application {
    configure().create()
}

fn create_with_database_sessions() -> Application {
    configure().with_envs([("SESSION_DRIVER", "database")]).create()
}

async fn forgot(app: &Application, email: &str) -> TestResponse {
    app.post("/admin/_forgot-password")
        .json(json!({ "email": email }))
        .await
}

fn reset_body(email: &str, token: &str) -> Value {
    json!({
        "email": email,
        "token": token,
        "password": NEW_PASSWORD,
        "password_confirmation": NEW_PASSWORD,
    })
}

async fn reset(app: &Application, email: &str, token: &str) -> TestResponse {
    app.post("/admin/_reset-password").json(reset_body(email, token)).await
}

async fn sign_in(app: &Application, email: &str, password: &str) -> TestResponse {
    app.post("/admin/_login")
        .json(json!({ "email": email, "password": password }))
        .await
}

/// The links the mail fake caught, oldest first.
fn links(fake: &MailFake) -> Vec<String> {
    fake.sent::<Message>()
        .iter()
        .map(|email| {
            let text = email.text().expect("a text body");
            let start = text.find("https://").expect("a link");
            text[start..].split_whitespace().next().unwrap().to_owned()
        })
        .collect()
}

fn token_of(link: &str) -> String {
    let start = link.find("token=").expect("token") + "token=".len();
    link[start..].split('&').next().unwrap().to_owned()
}

/// Turns two-step sign-in on for `user`, as the profile page leaves it.
async fn turn_on_two_factor(user: &User) {
    let recovery = hash::make(&Password::from("7K3QD-M9XAB")).await.unwrap();
    db::table("tinoleaf_two_factor")
        .insert(values! {
            user_id: user.id.to_string(),
            secret: laravel::crypt::encrypt_string("JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP").unwrap(),
            recovery_codes: serde_json::to_string(&[recovery.as_str()]).unwrap(),
            last_step: 0_i64,
            confirmed_at: Timestamp::now(),
            created_at: Timestamp::now(),
            updated_at: Timestamp::now(),
        })
        .await
        .unwrap();
}

#[laravel::test(app = common::create)]
async fn without_password_reset_both_endpoints_are_404_and_boot_says_nothing(app: Application) {
    let admin = user("admin").await;
    forgot(&app, &admin.email).await.assert_status(404);
    reset(&app, &admin.email, &"a".repeat(43)).await.assert_status(404);
    let html = app.get("/admin/login").await.text();
    assert!(!html.contains("password_reset"), "{html}");
}

#[laravel::test(app = create)]
async fn the_login_page_offers_it_and_its_pages_are_served(app: Application) {
    let html = app.get("/admin/login").await.text();
    assert!(html.contains("&quot;password_reset&quot;:true"), "{html}");
    for page in ["/admin/forgot-password", "/admin/reset-password?token=x&email=y"] {
        app.get(page).await.assert_status(200);
    }
}

#[laravel::test(app = create)]
async fn the_link_starts_with_app_url_whatever_host_the_request_names(app: Application) {
    let fake = mail::fake();
    let admin = user("admin").await;
    app.post("/admin/_forgot-password")
        .header("host", "evil.example.com")
        .header("x-forwarded-host", "evil.example.com")
        .header("forwarded", "host=evil.example.com")
        .json(json!({ "email": admin.email }))
        .await
        .assert_status(200);
    let sent = fake.sent::<Message>();
    assert_eq!(sent.len(), 1);
    assert!(sent[0].has_to(&admin.email));
    assert_eq!(sent[0].subject(), "Đặt lại mật khẩu Tiệm bánh Lá");
    let link = &links(&fake)[0];
    let email = admin.email.replace('@', "%40");
    assert!(
        link.starts_with(&format!("{APP_URL}/admin/reset-password?token=")),
        "{link}"
    );
    assert!(link.ends_with(&format!("&email={email}")), "{link}");
    assert_eq!(token_of(link).len(), 43);
    assert!(!sent[0].text().unwrap().contains("evil"));
    assert!(sent[0].text().unwrap().contains("30 phút"));
}

#[laravel::test(app = create)]
async fn every_email_gets_the_same_answer_and_only_a_real_allowed_one_is_mailed(app: Application) {
    let fake = mail::fake();
    let admin = user("admin").await;
    let locked: User = create!(User::factory() { role: "admin", is_locked: true })
        .await
        .unwrap();
    let customer = user("customer").await;

    let first = forgot(&app, &admin.email).await;
    first.assert_status(200);
    assert_schema("ActionResult", &first.json());
    assert_eq!(
        first.json(),
        json!({ "notification": {
            "status": "success",
            "title": "Nếu email có tài khoản, liên kết đặt lại mật khẩu đã được gửi.",
        } })
    );
    let body = first.text();
    for email in [
        "nobody@example.com",
        locked.email.as_str(),
        customer.email.as_str(),
        // Again within a minute: no second email.
        admin.email.as_str(),
    ] {
        let response = forgot(&app, email).await;
        response.assert_status(200);
        assert_eq!(response.text(), body, "{email}");
    }
    let sent = fake.sent::<Message>();
    assert_eq!(sent.len(), 1, "one email, to the admin only");
    assert!(sent[0].has_to(&admin.email));
}

#[laravel::test(app = create)]
async fn a_link_works_once_ends_the_sessions_and_two_step_sign_in_still_applies(app: Application) {
    let fake = mail::fake();
    let admin = user("admin").await;
    let signed = sign_in(&app, &admin.email, "password").await;
    signed.assert_status(204);
    let remembered = app
        .post("/admin/_login")
        .json(json!({ "email": admin.email, "password": "password", "remember": true }))
        .await;
    remembered.assert_status(204);
    let remember_token = || async {
        laravel::model::__query::<User>()
            .find(admin.id)
            .await
            .unwrap()
            .unwrap()
            .remember_token
    };
    let before = remember_token().await;
    assert!(before.is_some());

    forgot(&app, &admin.email).await.assert_status(200);
    let token = token_of(&links(&fake)[0]);
    assert_schema("ResetPasswordRequest", &reset_body(&admin.email, &token));
    let done = reset(&app, &admin.email, &token).await;
    done.assert_status(200).assert_guest();
    assert_schema("ActionResult", &done.json());
    assert_eq!(
        done.json()["notification"]["title"],
        "Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới."
    );

    // The old sessions and the remember cookie no longer open the panel.
    for old in [&signed, &remembered] {
        app.get("/admin/_me")
            .header("accept", "application/json")
            .with_cookies_from(old)
            .await
            .assert_status(401);
    }
    sign_in(&app, &admin.email, "password").await.assert_status(422);
    // Used once: the same token fails with the one message on `token`.
    reset(&app, &admin.email, &token)
        .await
        .assert_status(422)
        .assert_json_path(
            "errors.token.0",
            "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
        );
    let after = remember_token().await;
    assert!(after.is_some() && after != before, "a new remember token");

    // Two-step sign-in is not skipped by a reset.
    turn_on_two_factor(&admin).await;
    sign_in(&app, &admin.email, NEW_PASSWORD)
        .await
        .assert_status(200)
        .assert_json(json!({ "two_factor_required": true }))
        .assert_guest();
}

#[laravel::test(app = create_with_database_sessions)]
async fn a_reset_deletes_the_stored_sessions(app: Application) {
    let fake = mail::fake();
    let admin = user("admin").await;
    sign_in(&app, &admin.email, "password").await.assert_status(204);
    let count = || async {
        db::table("sessions")
            .filter(col("user_id").eq(admin.id))
            .count()
            .await
            .unwrap()
    };
    assert_eq!(count().await, 1);
    forgot(&app, &admin.email).await.assert_status(200);
    reset(&app, &admin.email, &token_of(&links(&fake)[0]))
        .await
        .assert_status(200);
    assert_eq!(count().await, 0);
}

#[laravel::test(app = create)]
async fn a_user_locked_after_the_link_cannot_use_it(app: Application) {
    let fake = mail::fake();
    let mut admin = user("admin").await;
    forgot(&app, &admin.email).await.assert_status(200);
    let token = token_of(&links(&fake)[0]);
    update!(admin { is_locked: true }).await.unwrap();
    reset(&app, &admin.email, &token)
        .await
        .assert_status(422)
        .assert_json_path(
            "errors.token.0",
            "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
        );
}

#[laravel::test(app = create)]
async fn a_token_works_only_for_its_own_email(app: Application) {
    let fake = mail::fake();
    let admin = user("admin").await;
    let other = user("admin").await;
    forgot(&app, &admin.email).await.assert_status(200);
    let token = token_of(&links(&fake)[0]);
    for (email, token) in [
        (other.email.as_str(), token.as_str()),
        ("nobody@example.com", token.as_str()),
        (admin.email.as_str(), "x".repeat(43).as_str()),
        (admin.email.as_str(), "short"),
        ("", token.as_str()),
    ] {
        reset(&app, email, token).await.assert_status(422).assert_json_path(
            "errors.token.0",
            "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
        );
    }
    // From another address: the five refusals above used up this one's tries.
    app.post("/admin/_reset-password")
        .with_ip([203, 0, 113, 50])
        .json(reset_body(&admin.email, &token))
        .await
        .assert_status(200);
}

#[laravel::test(app = create)]
async fn the_new_password_follows_the_profile_policy(app: Application) {
    let token = "t".repeat(43);
    for (password, confirmation, field, message) in [
        ("", "", "password", "Nhập mật khẩu mới."),
        ("ngan", "ngan", "password", "Mật khẩu mới cần ít nhất 12 ký tự."),
        (
            NEW_PASSWORD,
            "khac",
            "password_confirmation",
            "Mật khẩu nhập lại không khớp.",
        ),
    ] {
        app.post("/admin/_reset-password")
            .json(json!({
                "email": "a@example.com",
                "token": token,
                "password": password,
                "password_confirmation": confirmation,
            }))
            .await
            .assert_status(422)
            .assert_json_path(&format!("errors.{field}.0"), message);
    }
    forgot(&app, "")
        .await
        .assert_status(422)
        .assert_json_path("errors.email.0", "Nhập email.");
    forgot(&app, "khong-phai-email")
        .await
        .assert_status(422)
        .assert_json_path("errors.email.0", "Email không đúng định dạng.");
}

#[laravel::test(app = create)]
async fn three_links_per_email_and_ten_per_address_then_429(app: Application) {
    for _ in 0..3 {
        forgot(&app, "Nobody@Example.com").await.assert_status(200);
    }
    let refused = forgot(&app, "nobody@example.com").await;
    refused.assert_status(429).assert_header_present("retry-after");
    assert_schema("Error", &refused.json());

    for i in 0..10 {
        app.post("/admin/_forgot-password")
            .with_ip([203, 0, 113, 9])
            .json(json!({ "email": format!("someone{i}@example.com") }))
            .await
            .assert_status(200);
    }
    app.post("/admin/_forgot-password")
        .with_ip([203, 0, 113, 9])
        .json(json!({ "email": "another@example.com" }))
        .await
        .assert_status(429)
        .assert_header_present("retry-after");
}

#[laravel::test(app = create)]
async fn five_wrong_tokens_then_429_even_with_the_right_one(app: Application) {
    let fake = mail::fake();
    let admin = user("admin").await;
    forgot(&app, &admin.email).await.assert_status(200);
    let token = token_of(&links(&fake)[0]);
    for _ in 0..5 {
        reset(&app, &admin.email, &"w".repeat(43)).await.assert_status(422);
    }
    reset(&app, &admin.email, &token)
        .await
        .assert_status(429)
        .assert_header_present("retry-after");
    sign_in(&app, &admin.email, "password").await.assert_status(204);
}

#[laravel::test(app = create)]
async fn the_link_needs_csrf_like_every_other_write(app: Application) {
    app.post("/admin/_forgot-password")
        .header("sec-fetch-site", "cross-site")
        .json(json!({ "email": "a@example.com" }))
        .await
        .assert_status(403)
        .assert_json_path("message", "CSRF token mismatch.");
}

fn create_without_app_key() -> Application {
    configure().with_envs([("APP_KEY", "")]).create()
}

#[laravel::test(app = create_without_app_key)]
async fn without_app_key_both_endpoints_fail_the_same_for_every_email(app: Application) {
    let fake = mail::fake();
    let admin = user("admin").await;
    forgot(&app, &admin.email).await.assert_status(500);
    forgot(&app, "nobody@example.com").await.assert_status(500);
    reset(&app, &admin.email, &"t".repeat(43)).await.assert_status(500);
    reset(&app, "nobody@example.com", &"t".repeat(43))
        .await
        .assert_status(500);
    assert!(links(&fake).is_empty());
}
