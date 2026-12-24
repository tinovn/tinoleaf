//! `Panel::sign_in`: the app checks the password and the code, Tinoleaf keeps the limits, the session id,
//! `access` and `login_guard` (`schema/v1/http-contract.md` §4).

mod common;

use std::collections::HashMap;
use std::fmt::{Debug, Write as _};
use std::sync::{Arc, Mutex};

use common::{TestRenderer, User, assert_schema, fixture, panel};
use laravel::hash::Password;
use laravel::model::create;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use laravel::time::ToSpan;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

/// Password steps the provider was asked for, by email: each test signs in emails of its own.
static ASKED: Mutex<Option<HashMap<String, u32>>> = Mutex::new(None);

fn asked(email: &str) -> u32 {
    let asked = ASKED.lock().unwrap();
    asked
        .as_ref()
        .and_then(|asked| asked.get(email).copied())
        .unwrap_or_default()
}

/// Accounts of another service: the password picks the answer, and the user is the app's own row.
struct Elsewhere;

impl Elsewhere {
    async fn accept(email: &str, request: &SignInRequest) -> laravel::Result<SignIn<User>> {
        request.session()?.put("elsewhere.token", "token-of-elsewhere");
        request.with_cookie(("elsewhere", "cookie-of-elsewhere"));
        let user = User::query().filter(User::email.eq(email)).first().await?;
        Ok(user.map_or(SignIn::Refused(None), SignIn::User))
    }
}

impl SignInProvider<User> for Elsewhere {
    async fn password(
        &self,
        email: &str,
        password: &Password,
        request: &SignInRequest,
    ) -> laravel::Result<SignIn<User>> {
        *ASKED
            .lock()
            .unwrap()
            .get_or_insert_default()
            .entry(email.to_owned())
            .or_default() += 1;
        match password.as_str() {
            "right" => Self::accept(email, request).await,
            "needs code" => Ok(SignIn::TwoFactor(
                json!({ "email": email, "ticket": "ticket-of-elsewhere" }),
            )),
            "closed" => Ok(SignIn::Refused(Some("Tài khoản đã khóa ở Elsewhere.".to_owned()))),
            "broken" => {
                request.session()?.put("elsewhere.token", "half-done");
                Err(laravel::Error::msg("Elsewhere does not answer"))
            }
            _ => Ok(SignIn::Refused(None)),
        }
    }

    async fn two_factor(&self, pending: Value, code: &str, request: &SignInRequest) -> laravel::Result<SignIn<User>> {
        assert_eq!(pending["ticket"], "ticket-of-elsewhere");
        match code {
            "123456" => Self::accept(pending["email"].as_str().unwrap(), request).await,
            "777777" => Ok(SignIn::TwoFactor(pending)),
            "000000" => Ok(SignIn::Refused(Some("Mã đã hết hạn ở Elsewhere.".to_owned()))),
            _ => Ok(SignIn::Refused(None)),
        }
    }

    async fn signed_out(&self, user: &User, request: &SignInRequest) -> laravel::Result<()> {
        // The session still holds what the provider wrote at sign-in.
        assert!(request.session()?.has("elsewhere.token"));
        request.without_cookie("elsewhere");
        if user.name == "Unreachable" {
            return Err(laravel::Error::msg("Elsewhere does not answer"));
        }
        Ok(())
    }
}

fn elsewhere() -> Panel<User> {
    panel().sign_in(Elsewhere)
}

fn create() -> Application {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(elsewhere)).create()
}

fn create_with_ip_limit() -> Application {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(|| elsewhere().login_ip_limit(7)))
        .create()
}

async fn person(email: &str) -> User {
    create!(User::factory() { role: "admin", email: email }).await.unwrap()
}

async fn password_step(app: &Application, email: &str, password: &str) -> TestResponse {
    app.post("/admin/_login")
        .json(json!({ "email": email, "password": password }))
        .await
}

async fn code_step(app: &Application, after: &TestResponse, code: &str) -> TestResponse {
    app.post("/admin/_login/2fa")
        .with_cookies_from(after)
        .json(json!({ "code": code }))
        .await
}

#[laravel::test(app = create)]
async fn sign_in_provider_signs_its_user_in_and_sends_its_cookies(app: Application) {
    let lan = person("lan@example.com").await;
    let response = password_step(&app, "  lan@example.com ", "right").await;
    response
        .assert_status(204)
        .assert_authenticated_as(&lan)
        .assert_cookie("elsewhere", "cookie-of-elsewhere");
}

#[laravel::test(app = create)]
async fn provider_session_data_survives_the_new_session_id(app: Application) {
    let lan = person("lan@example.com").await;
    let shell = app.get("/admin/login").await;
    let response = app
        .post("/admin/_login")
        .with_cookies_from(&shell)
        .json(json!({ "email": lan.email, "password": "right" }))
        .await;
    response
        .assert_status(204)
        .assert_session_has("elsewhere.token", "token-of-elsewhere");
    assert_ne!(shell.cookie("laravel_session"), response.cookie("laravel_session"));
    // And on the next request, under the new id.
    app.get("/admin/_me")
        .with_cookies_from(&response)
        .await
        .assert_ok()
        .assert_session_has("elsewhere.token", "token-of-elsewhere");
}

#[laravel::test(app = create)]
async fn sign_in_provider_wrong_password_counts_against_limits(app: Application) {
    person("counted@example.com").await;
    for _ in 0..5 {
        let response = password_step(&app, "counted@example.com", "wrong").await;
        response.assert_status(422).assert_guest();
        assert_eq!(response.json(), fixture("validation-error.login"));
    }
    assert_eq!(asked("counted@example.com"), 5);
    password_step(&app, "counted@example.com", "right")
        .await
        .assert_status(429)
        .assert_guest();
    assert_eq!(
        asked("counted@example.com"),
        5,
        "the provider is not asked past the limit"
    );
}

#[laravel::test(app = create)]
async fn a_refusal_shows_the_provider_text_under_the_email(app: Application) {
    password_step(&app, "lan@example.com", "closed")
        .await
        .assert_status(422)
        .assert_json_path("errors.email.0", "Tài khoản đã khóa ở Elsewhere.")
        .assert_guest();
}

#[laravel::test(app = create)]
async fn the_panel_still_refuses_a_user_the_provider_accepts(app: Application) {
    create!(User::factory() { role: "customer", email: "customer@example.com" })
        .await
        .unwrap();
    create!(User::factory() { role: "admin", email: "locked@example.com", is_locked: true })
        .await
        .unwrap();
    let wrong = password_step(&app, "customer@example.com", "wrong").await;
    for email in ["customer@example.com", "locked@example.com"] {
        let response = password_step(&app, email, "right").await;
        response
            .assert_status(422)
            .assert_guest()
            .assert_cookie_missing("elsewhere")
            .assert_session_missing("elsewhere");
        assert_eq!(response.json(), wrong.json(), "the answer of a wrong password");

        // After the code too, and the waiting sign-in is dropped.
        let challenge = password_step(&app, email, "needs code").await;
        let response = code_step(&app, &challenge, "123456").await;
        response
            .assert_status(422)
            .assert_json_path(
                "errors.code.0",
                "Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.",
            )
            .assert_guest()
            .assert_cookie_missing("elsewhere")
            .assert_session_missing("elsewhere")
            .assert_session_missing("tinoleaf.admin.pending_sign_in");
    }
}

#[laravel::test(app = create)]
async fn a_provider_error_signs_no_one_in_and_keeps_nothing(app: Application) {
    person("lan@example.com").await;
    password_step(&app, "lan@example.com", "broken")
        .await
        .assert_status(500)
        .assert_guest()
        .assert_session_missing("elsewhere");
}

#[laravel::test(app = create)]
async fn sign_in_provider_asks_for_a_code_and_finishes_with_it(app: Application) {
    let lan = person("lan@example.com").await;
    let challenge = password_step(&app, "lan@example.com", "needs code").await;
    challenge.assert_status(200).assert_guest();
    challenge.assert_json(json!({ "two_factor_required": true }));
    assert_schema("LoginChallengeResponse", &challenge.json());

    code_step(&app, &challenge, "111111")
        .await
        .assert_status(422)
        .assert_json_path("errors.code.0", "Mã xác thực không đúng hoặc đã được dùng.")
        .assert_guest();
    code_step(&app, &challenge, "000000")
        .await
        .assert_status(422)
        .assert_json_path("errors.code.0", "Mã đã hết hạn ở Elsewhere.");
    let done = code_step(&app, &challenge, " 123456 ").await;
    done.assert_status(204)
        .assert_authenticated_as(&lan)
        .assert_cookie("elsewhere", "cookie-of-elsewhere")
        .assert_session_has("elsewhere.token", "token-of-elsewhere")
        .assert_session_missing("tinoleaf.admin.pending_sign_in");
    assert_ne!(challenge.cookie("laravel_session"), done.cookie("laravel_session"));
}

#[laravel::test(app = create)]
async fn five_codes_of_one_account_drop_the_sign_in(app: Application) {
    person("lan@example.com").await;
    let challenge = password_step(&app, "lan@example.com", "needs code").await;
    for _ in 0..5 {
        code_step(&app, &challenge, "111111").await.assert_status(422);
    }
    code_step(&app, &challenge, "123456")
        .await
        .assert_status(429)
        .assert_guest()
        .assert_session_missing("tinoleaf.admin.pending_sign_in");
}

#[laravel::test(app = create)]
async fn sign_in_provider_two_factor_expires_after_five_minutes(app: Application) {
    let lan = person("lan@example.com").await;
    let challenge = password_step(&app, "lan@example.com", "needs code").await;
    app.travel(299.seconds());
    // Asking for one more code does not extend the five minutes.
    let again = code_step(&app, &challenge, "777777").await;
    again.assert_status(200).assert_guest();
    again.assert_json(json!({ "two_factor_required": true }));
    app.travel(1.seconds());
    code_step(&app, &again, "123456")
        .await
        .assert_status(422)
        .assert_json_path(
            "errors.code.0",
            "Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.",
        )
        .assert_guest()
        .assert_session_missing("tinoleaf.admin.pending_sign_in");

    let challenge = password_step(&app, "lan@example.com", "needs code").await;
    app.travel(299.seconds());
    code_step(&app, &challenge, "123456")
        .await
        .assert_status(204)
        .assert_authenticated_as(&lan);
}

#[laravel::test(app = create)]
async fn remember_is_ignored_with_a_provider(app: Application) {
    let lan = person("lan@example.com").await;
    let sign_in = |password: &str| {
        app.post("/admin/_login")
            .json(json!({ "email": lan.email, "password": password, "remember": true }))
    };
    sign_in("right")
        .await
        .assert_status(204)
        .assert_authenticated_as(&lan)
        .assert_cookie_missing("remember_web");
    let challenge = sign_in("needs code").await;
    challenge.assert_status(200);
    code_step(&app, &challenge, "123456")
        .await
        .assert_status(204)
        .assert_authenticated_as(&lan)
        .assert_cookie_missing("remember_web");
}

#[laravel::test(app = create_with_ip_limit)]
async fn login_ip_limit_is_configurable_for_password_and_code(app: Application) {
    const OFFICE: [u8; 4] = [203, 0, 113, 40];
    const ELSEWHERE: [u8; 4] = [203, 0, 113, 41];
    let password = |ip: [u8; 4], email: String| {
        app.post("/admin/_login")
            .with_ip(ip)
            .json(json!({ "email": email, "password": "needs code" }))
    };
    let code = |ip: [u8; 4], after: &TestResponse| {
        app.post("/admin/_login/2fa")
            .with_ip(ip)
            .with_cookies_from(after)
            .json(json!({ "code": "123456" }))
    };
    let mut waiting = Vec::new();
    for i in 0..8 {
        person(&format!("office{i}@example.com")).await;
        if i < 7 {
            let challenge = password(OFFICE, format!("office{i}@example.com")).await;
            challenge.assert_status(200);
            waiting.push(challenge);
        }
    }
    // Right passwords count too; another address still signs in.
    password(OFFICE, "office7@example.com".to_owned())
        .await
        .assert_status(429);
    let eighth = password(ELSEWHERE, "office7@example.com".to_owned()).await;
    eighth.assert_status(200);

    for challenge in &waiting {
        code(OFFICE, challenge).await.assert_status(204);
    }
    code(OFFICE, &eighth).await.assert_status(429).assert_guest();
}

#[laravel::test(app = create)]
async fn signed_out_error_still_ends_the_session(app: Application) {
    for name in ["Lan", "Unreachable"] {
        let user = create!(User::factory() { role: "admin", name: name, email: format!("{name}@example.com") })
            .await
            .unwrap();
        let signed_in = password_step(&app, &user.email, "right").await;
        signed_in.assert_status(204);
        let out = app.post("/admin/_logout").with_cookies_from(&signed_in).await;
        out.assert_status(204)
            .assert_guest()
            .assert_session_missing("elsewhere")
            .assert_cookie_expired("elsewhere");
        app.get("/admin/_me")
            .header("accept", "application/json")
            .with_cookies_from(&out)
            .await
            .assert_status(401);
    }
    // A guest has nothing to end elsewhere.
    app.post("/admin/_logout").await.assert_status(204);
}

#[laravel::test(app = create)]
async fn the_login_page_knows_the_app_checks_sign_ins(app: Application) {
    app.get("/admin/login")
        .await
        .assert_ok()
        .assert_see("&quot;external_sign_in&quot;:true");
}

#[laravel::test(app = common::create)]
async fn a_panel_without_a_provider_does_not_say_so(app: Application) {
    app.get("/admin/login")
        .await
        .assert_ok()
        .assert_dont_see("external_sign_in");
}

/// Writes every event and span, of every level, to one text.
#[derive(Clone, Default)]
struct Log(Arc<Mutex<String>>);

impl tracing::field::Visit for Log {
    fn record_debug(&mut self, field: &tracing::field::Field, value: &dyn Debug) {
        write!(self.0.lock().unwrap(), "{field}={value:?} ").unwrap();
    }
}

impl tracing::Subscriber for Log {
    fn enabled(&self, _: &tracing::Metadata<'_>) -> bool {
        true
    }
    fn new_span(&self, span: &tracing::span::Attributes<'_>) -> tracing::span::Id {
        span.record(&mut self.clone());
        tracing::span::Id::from_u64(1)
    }
    fn record(&self, _: &tracing::span::Id, values: &tracing::span::Record<'_>) {
        values.record(&mut self.clone());
    }
    fn record_follows_from(&self, _: &tracing::span::Id, _: &tracing::span::Id) {}
    fn event(&self, event: &tracing::Event<'_>) {
        event.record(&mut self.clone());
        self.0.lock().unwrap().push('\n');
    }
    fn enter(&self, _: &tracing::span::Id) {}
    fn exit(&self, _: &tracing::span::Id) {}
}

#[laravel::test(app = create)]
async fn the_password_the_code_and_pending_are_never_logged(app: Application) {
    let log = Log::default();
    // While one subscriber is registered, `tracing` asks only the thread that reaches an event first whether anyone
    // listens. The tests beside this one have no subscriber, so they would turn events off for this one too. With a
    // second one registered, it asks them all.
    let _second = tracing::Dispatch::new(log.clone());
    let _guard = tracing::subscriber::set_default(log.clone());
    create!(User::factory() { role: "admin", name: "Unreachable", email: "lan@example.com" })
        .await
        .unwrap();
    password_step(&app, "lan@example.com", "broken")
        .await
        .assert_status(500);
    let challenge = password_step(&app, "lan@example.com", "needs code").await;
    code_step(&app, &challenge, "111111").await.assert_status(422);
    let done = code_step(&app, &challenge, "123456").await;
    done.assert_status(204);
    app.post("/admin/_logout")
        .with_cookies_from(&done)
        .await
        .assert_status(204);

    let log = log.0.lock().unwrap();
    // The errors are there, so the log was listened to.
    assert!(log.contains("Elsewhere does not answer"), "{log}");
    assert!(log.contains("signed_out of the sign-in provider"), "{log}");
    for secret in [
        "needs code",
        "111111",
        "123456",
        "ticket-of-elsewhere",
        "token-of-elsewhere",
    ] {
        assert!(!log.contains(secret), "`{secret}` is in the log: {log}");
    }
}

#[test]
fn an_answer_and_its_request_print_no_secret() {
    let answer: SignIn<User> = SignIn::TwoFactor(json!("ticket-of-elsewhere"));
    assert_eq!(format!("{answer:?}"), "TwoFactor(..)");
}
