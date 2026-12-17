//! Hooks for the host app: the TOTP secret cipher (`TinoleafServiceProvider::totp_cipher`), step-up
//! `two_factor::verify_totp`, and the `RequestContext` that custom actions and create/update/delete hooks
//! read. `HookResource` keeps the 0.2.6 signatures of `Resource::create`/`update`/`delete` and of action
//! handlers: the hooks are added without changing them.

mod common;

use common::{Category, NameInput, TestRenderer, User, user};
use data_encoding::BASE32_NOPAD;
use hmac::{Hmac, KeyInit, Mac};
use laravel::db::{self, Builder, col, values};
use laravel::model::{create, update};
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::{InvalidInput, ValidationError};
use serde_json::{Value, json};
use sha1::Sha1;
use tinoleaf::prelude::*;
use tinoleaf::two_factor::{CipherFuture, TotpSecretCipher, TotpVerification, verify_totp};
use tinoleaf::{RequestContext, TinoleafServiceProvider};

const SECRET: &str = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

// ---------------------------------------------------------------------------------------------------------
// The app: one panel with two-step sign-in, roles in the account menu, and a resource whose hooks and
// actions report what they see.
// ---------------------------------------------------------------------------------------------------------

/// What a hook or an action sees of the request: `[panel|user|roles|ip|port|request id]`.
fn seen() -> String {
    match RequestContext::current() {
        Some(request) => format!(
            "[{}|{}|{}|{}|{}|{}]",
            request.panel_id,
            request.user_id,
            request.user_roles.unwrap_or_default(),
            request.ip,
            request.port.map_or_else(|| "-".to_owned(), |port| port.to_string()),
            request.request_id.unwrap_or_default(),
        ),
        None => "[none]".to_owned(),
    }
}

#[laravel::input]
#[validate(authenticated)]
pub struct CodeInput {
    // An empty field arrives as `null`.
    pub code: Option<String>,
}

/// Asks for a code again: the answer of `verify_totp` as the toast title.
fn step_up() -> HeaderAction<User, TypedInput<CodeInput>> {
    HeaderAction::with_input::<CodeInput>("step-up", "Xác thực lại")
        .field(TextInput::make_untyped("code").label("Mã xác thực"))
        .can_run(|user: &User| user.role == "admin")
        .handle(|ctx: ActionContext<User>, input: CodeInput| async move {
            let answer = verify_totp(&*ctx.user, input.code.as_deref().unwrap_or_default()).await?;
            Ok(ActionOutcome::info(format!("{answer:?}")))
        })
}

/// Asks for a code, then fails whatever the answer (`422` on `code` naming it), so its transaction rolls
/// back, as a handler that refuses a wrong code with `invalid!` does.
fn step_up_then_fail() -> HeaderAction<User, TypedInput<CodeInput>> {
    HeaderAction::with_input::<CodeInput>("step-up-then-fail", "Xác thực rồi lỗi")
        .field(TextInput::make_untyped("code").label("Mã xác thực"))
        .can_run(|user: &User| user.role == "admin")
        .handle(|ctx: ActionContext<User>, input: CodeInput| async move {
            let answer = verify_totp(&*ctx.user, input.code.as_deref().unwrap_or_default()).await?;
            Err(ValidationError::Invalid(InvalidInput::new().with("code", format!("{answer:?}"))).into())
        })
}

/// Asks for a code of another account than the signed-in one: refused with an error.
fn step_up_for_another() -> HeaderAction<User, TypedInput<CodeInput>> {
    HeaderAction::with_input::<CodeInput>("step-up-for-another", "Xác thực người khác")
        .field(TextInput::make_untyped("code").label("Mã xác thực"))
        .can_run(|user: &User| user.role == "admin")
        .handle(|ctx: ActionContext<User>, input: CodeInput| async move {
            let other = User::query()
                .filter(User::id.ne(ctx.user.id))
                .first()
                .await?
                .expect("another user");
            let answer = verify_totp(&other, input.code.as_deref().unwrap_or_default()).await?;
            Ok(ActionOutcome::info(format!("{answer:?}")))
        })
}

/// A 0.2.6-style handler (`|_ctx| ..`) that reads the request context.
fn whoami() -> HeaderAction<User> {
    HeaderAction::make("whoami", "Tôi là ai")
        .can_run(|user: &User| user.role == "admin")
        .handle(|_ctx| async move { Ok(ActionOutcome::info(seen())) })
}

struct HookResource;

impl Resource for HookResource {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "audited";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "mục"
    }
    fn plural_label() -> &'static str {
        "Mục"
    }
    fn table(table: Table<Category>) -> Table<Category> {
        table
            .column(TextColumn::make(Category::name))
            .action(EditAction)
            .action(DeleteAction)
            .header_action(step_up())
            .header_action(step_up_then_fail())
            .header_action(step_up_for_another())
            .header_action(whoami())
    }
    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name))
    }
    fn query(_user: &User) -> Builder<Category> {
        Category::query()
    }
    fn can_view_any(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_view(user: &User, _record: &Category) -> bool {
        user.role == "admin"
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _record: &Category) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &Category) -> bool {
        user.role == "admin"
    }
    // The 0.2.6 signatures, unchanged: the context is read, not passed.
    async fn create(input: NameInput) -> laravel::Result<Category> {
        create!(Category {
            name: format!("{} {}", input.name, seen())
        })
        .await
    }
    async fn update(mut record: Category, input: NameInput) -> laravel::Result<Category> {
        update!(record {
            name: format!("{} {}", input.name, seen())
        })
        .await?;
        Ok(record)
    }
    async fn delete(record: Category) -> laravel::Result<()> {
        create!(Category {
            name: format!("deleted {} {}", record.id, seen())
        })
        .await?;
        record.delete().await?;
        Ok(())
    }
}

fn shop() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .user_roles(|user: &User| (user.role == "admin").then(|| "Chủ cửa hàng".to_owned()))
        .profile(Profile::new().two_factor("Tiệm bánh Lá"))
        .resource::<HookResource>()
}

// ---------------------------------------------------------------------------------------------------------
// A cipher for the tests: the secret reversed behind a prefix naming its user, or one of its failures.
// ---------------------------------------------------------------------------------------------------------

#[derive(Clone, Copy)]
enum Mode {
    Works,
    FailsToEncrypt,
    FailsToDecrypt,
    HandsBackThePlainSecret,
    DecryptsToNothing,
}

struct TestCipher(Mode);

fn sealed(user_id: &str, secret: &str) -> String {
    format!("test-cipher:{user_id}:{}", secret.chars().rev().collect::<String>())
}

impl TotpSecretCipher for TestCipher {
    fn encrypt<'a>(&'a self, user_id: &'a str, secret: &'a str) -> CipherFuture<'a> {
        Box::pin(async move {
            match self.0 {
                Mode::FailsToEncrypt => Err(laravel::Error::msg("the key service is down")),
                Mode::HandsBackThePlainSecret => Ok(secret.to_owned()),
                Mode::Works | Mode::FailsToDecrypt | Mode::DecryptsToNothing => Ok(sealed(user_id, secret)),
            }
        })
    }

    fn decrypt<'a>(&'a self, user_id: &'a str, stored: &'a str) -> CipherFuture<'a> {
        Box::pin(async move {
            match self.0 {
                Mode::FailsToDecrypt => return Err(laravel::Error::msg("the key service is down")),
                // An empty key would make every code computable by anyone.
                Mode::DecryptsToNothing => return Ok(String::new()),
                _ => {}
            }
            let reversed = stored
                .strip_prefix(&format!("test-cipher:{user_id}:"))
                .ok_or_else(|| laravel::Error::msg("not sealed by this cipher for this user"))?;
            Ok(reversed.chars().rev().collect())
        })
    }
}

fn app_with(provider: TinoleafServiceProvider<TestRenderer>) -> Application {
    common::configure_with(provider.panel(shop)).create()
}

fn without_cipher() -> Application {
    app_with(TinoleafServiceProvider::new())
}

fn with_cipher() -> Application {
    app_with(TinoleafServiceProvider::new().totp_cipher(TestCipher(Mode::Works)))
}

fn failing_encrypt() -> Application {
    app_with(TinoleafServiceProvider::new().totp_cipher(TestCipher(Mode::FailsToEncrypt)))
}

fn failing_decrypt() -> Application {
    app_with(TinoleafServiceProvider::new().totp_cipher(TestCipher(Mode::FailsToDecrypt)))
}

fn plain_cipher() -> Application {
    app_with(TinoleafServiceProvider::new().totp_cipher(TestCipher(Mode::HandsBackThePlainSecret)))
}

fn empty_cipher() -> Application {
    app_with(TinoleafServiceProvider::new().totp_cipher(TestCipher(Mode::DecryptsToNothing)))
}

/// Counts codes in the `database` cache store, whose writes join an open transaction.
fn database_cache() -> Application {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(shop))
        .with_envs([("CACHE_STORE", "database")])
        .create()
}

/// Trusts the proxies of `10.0.0.0/8`, as an app behind a load balancer does.
fn behind_proxy() -> Application {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(shop))
        .with_middleware(|middleware, _| {
            middleware.trust_proxies(["10.0.0.0/8"]);
        })
        .create()
}

// ---------------------------------------------------------------------------------------------------------
// Helpers.
// ---------------------------------------------------------------------------------------------------------

fn step_now() -> i64 {
    Timestamp::now().as_second().div_euclid(30)
}

fn code_of(secret: &str, step: i64) -> String {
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

fn code(step: i64) -> String {
    code_of(SECRET, step)
}

/// Five codes outside the window of now: wrong whatever the clock does during the test.
fn wrong_codes() -> Vec<String> {
    let window: Vec<String> = (-2..=2).map(|delta| code(step_now() + delta)).collect();
    (0..)
        .map(|n| format!("{n:06}"))
        .filter(|wrong| !window.contains(wrong))
        .take(5)
        .collect()
}

/// Turns two-step sign-in on for `user` with [`SECRET`] stored as `stored`.
async fn turn_on(user: &User, stored: String) {
    db::table("tinoleaf_two_factor")
        .insert(values! {
            user_id: user.id.to_string(),
            secret: stored,
            last_step: 0_i64,
            confirmed_at: Timestamp::now(),
            created_at: Timestamp::now(),
            updated_at: Timestamp::now(),
        })
        .await
        .unwrap();
}

#[derive(db::FromRow)]
struct StoredRow {
    secret: String,
    last_step: i64,
    confirmed_at: Option<Timestamp>,
}

async fn stored_row(user: &User) -> Option<StoredRow> {
    db::table("tinoleaf_two_factor")
        .select(["secret", "last_step", "confirmed_at"])
        .filter(col("user_id").eq(user.id.to_string()))
        .first::<StoredRow>()
        .await
        .unwrap()
}

async fn password_step(app: &Application, user: &User) -> TestResponse {
    app.post("/admin/_login")
        .json(json!({ "email": user.email, "password": "password" }))
        .await
}

async fn code_step(app: &Application, after: &TestResponse, code: &str) -> TestResponse {
    app.post("/admin/_login/2fa")
        .with_cookies_from(after)
        .json(json!({ "code": code }))
        .await
}

async fn post(app: &Application, after: &TestResponse, path: &str, body: Value) -> TestResponse {
    app.post(path).with_cookies_from(after).json(body).await
}

/// Runs the step-up action as `user` and returns the answer of `verify_totp` (`"Verified"`, ...).
async fn step_up_as(app: &Application, user: &User, code: &str) -> TestResponse {
    app.post("/admin/_action/audited/step-up")
        .acting_as(user)
        .json(json!({ "data": { "code": code } }))
        .await
}

/// Runs the failing step-up action as `user` and returns the answer it failed with.
async fn failing_answer(app: &Application, user: &User, code: &str) -> String {
    let response = app
        .post("/admin/_action/audited/step-up-then-fail")
        .acting_as(user)
        .json(json!({ "data": { "code": code } }))
        .await;
    response.assert_status(422);
    response.json()["errors"]["code"][0].as_str().unwrap().to_owned()
}

async fn answer(app: &Application, user: &User, code: &str) -> String {
    let response = step_up_as(app, user, code).await;
    response.assert_status(200);
    response.json()["notification"]["title"].as_str().unwrap().to_owned()
}

// ---------------------------------------------------------------------------------------------------------
// TOTP secret cipher.
// ---------------------------------------------------------------------------------------------------------

#[laravel::test(app = without_cipher)]
async fn without_a_cipher_the_secret_is_still_encrypted_with_the_app_key(app: Application) {
    let admin = user("admin").await;
    let signed = password_step(&app, &admin).await;
    signed.assert_status(204);
    let setup = post(
        &app,
        &signed,
        "/admin/_profile/2fa/setup",
        json!({ "current_password": "password" }),
    )
    .await;
    setup.assert_status(200);
    let secret = setup.json()["secret"].as_str().unwrap().replace(' ', "");
    let row = stored_row(&admin).await.expect("a row");
    assert_eq!(laravel::crypt::decrypt_string(&row.secret).unwrap(), secret);
}

#[laravel::test(app = with_cipher)]
async fn the_cipher_seals_the_secret_at_setup_and_opens_it_to_check_codes(app: Application) {
    let admin = user("admin").await;
    let signed = password_step(&app, &admin).await;
    let setup = post(
        &app,
        &signed,
        "/admin/_profile/2fa/setup",
        json!({ "current_password": "password" }),
    )
    .await;
    setup.assert_status(200);
    let secret = setup.json()["secret"].as_str().unwrap().replace(' ', "");
    let row = stored_row(&admin).await.expect("a row");
    assert_eq!(row.secret, sealed(&admin.id.to_string(), &secret));
    assert!(
        laravel::crypt::decrypt_string(&row.secret).is_err(),
        "not the app key's"
    );

    let now = step_now();
    post(
        &app,
        &signed,
        "/admin/_profile/2fa/confirm",
        json!({ "code": code_of(&secret, now) }),
    )
    .await
    .assert_status(200);
    app.post("/admin/_logout").with_cookies_from(&signed).await;

    let challenge = password_step(&app, &admin).await;
    challenge.assert_status(200).assert_guest();
    code_step(&app, &challenge, &code_of(&secret, now + 1))
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);
}

#[laravel::test(app = failing_encrypt)]
async fn a_failing_encrypt_stores_nothing_and_leaves_sign_in_as_it_was(app: Application) {
    let admin = user("admin").await;
    let signed = password_step(&app, &admin).await;
    post(
        &app,
        &signed,
        "/admin/_profile/2fa/setup",
        json!({ "current_password": "password" }),
    )
    .await
    .assert_status(500);
    assert!(
        stored_row(&admin).await.is_none(),
        "nothing stored, in plain text or otherwise"
    );
    app.post("/admin/_logout").with_cookies_from(&signed).await;
    password_step(&app, &admin).await.assert_status(204);
}

#[laravel::test(app = plain_cipher)]
async fn a_cipher_that_hands_back_the_plain_secret_is_refused(app: Application) {
    let admin = user("admin").await;
    let signed = password_step(&app, &admin).await;
    post(
        &app,
        &signed,
        "/admin/_profile/2fa/setup",
        json!({ "current_password": "password" }),
    )
    .await
    .assert_status(500);
    assert!(stored_row(&admin).await.is_none());
}

#[laravel::test(app = failing_decrypt)]
async fn a_failing_decrypt_refuses_the_sign_in_code(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    let challenge = password_step(&app, &admin).await;
    challenge.assert_status(200);
    code_step(&app, &challenge, &code(step_now()))
        .await
        .assert_status(500)
        .assert_guest();
    assert_eq!(stored_row(&admin).await.unwrap().last_step, 0, "no step used");
}

#[laravel::test(app = failing_decrypt)]
async fn a_failing_decrypt_does_not_confirm_a_setup(app: Application) {
    let admin = user("admin").await;
    let signed = password_step(&app, &admin).await;
    let setup = post(
        &app,
        &signed,
        "/admin/_profile/2fa/setup",
        json!({ "current_password": "password" }),
    )
    .await;
    setup.assert_status(200);
    let secret = setup.json()["secret"].as_str().unwrap().replace(' ', "");
    post(
        &app,
        &signed,
        "/admin/_profile/2fa/confirm",
        json!({ "code": code_of(&secret, step_now()) }),
    )
    .await
    .assert_status(500);
    assert!(stored_row(&admin).await.unwrap().confirmed_at.is_none(), "still off");
}

#[laravel::test(app = with_cipher)]
async fn with_a_cipher_a_secret_under_the_app_key_is_not_read(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, laravel::crypt::encrypt_string(SECRET).unwrap()).await;
    let challenge = password_step(&app, &admin).await;
    code_step(&app, &challenge, &code(step_now()))
        .await
        .assert_status(500)
        .assert_guest();
    assert_eq!(
        answer_status(&app, &admin, &code(step_now())).await,
        500,
        "no fallback at step-up either"
    );
}

async fn answer_status(app: &Application, user: &User, code: &str) -> u16 {
    step_up_as(app, user, code).await.status().as_u16()
}

// ---------------------------------------------------------------------------------------------------------
// Step-up: verify_totp.
// ---------------------------------------------------------------------------------------------------------

#[laravel::test(app = with_cipher)]
async fn step_up_accepts_a_right_code_once(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    let now = step_now();
    assert_eq!(answer(&app, &admin, &code(now)).await, "Verified");
    assert_eq!(answer(&app, &admin, &code(now)).await, "Invalid");
    assert_eq!(answer(&app, &admin, "").await, "Invalid");
    assert_eq!(
        answer(&app, &admin, "7K3QD-M9XAB").await,
        "Invalid",
        "no recovery codes"
    );
    assert_eq!(answer(&app, &admin, &code(now + 1)).await, "Verified");
}

#[laravel::test(app = with_cipher)]
async fn a_user_without_two_step_sign_in_is_not_enrolled(app: Application) {
    let admin = user("admin").await;
    assert_eq!(answer(&app, &admin, "123456").await, "NotEnrolled");
}

#[laravel::test(app = with_cipher)]
async fn step_up_refuses_another_account_than_the_signed_in_user(app: Application) {
    let admin = user("admin").await;
    let other = user("admin").await;
    turn_on(&other, sealed(&other.id.to_string(), SECRET)).await;
    let response = app
        .post("/admin/_action/audited/step-up-for-another")
        .acting_as(&admin)
        .json(json!({ "data": { "code": code(step_now()) } }))
        .await;
    assert_eq!(response.status().as_u16(), 500, "an error, not an answer");
    assert_eq!(
        stored_row(&other).await.unwrap().last_step,
        0,
        "the other account's code was not used"
    );
    // The other account can still use that code itself.
    assert_eq!(answer(&app, &other, &code(step_now())).await, "Verified");
}

#[laravel::test(app = with_cipher)]
async fn a_code_used_at_step_up_is_refused_at_sign_in(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    let now = step_now();
    assert_eq!(answer(&app, &admin, &code(now)).await, "Verified");

    let challenge = password_step(&app, &admin).await;
    code_step(&app, &challenge, &code(now))
        .await
        .assert_status(422)
        .assert_json_path("errors.code.0", "Mã xác thực không đúng hoặc đã được dùng.")
        .assert_guest();
    code_step(&app, &challenge, &code(now + 1))
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);
}

#[laravel::test(app = with_cipher)]
async fn a_code_used_at_sign_in_is_refused_at_step_up(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    let now = step_now();
    let challenge = password_step(&app, &admin).await;
    code_step(&app, &challenge, &code(now)).await.assert_status(204);

    assert_eq!(answer(&app, &admin, &code(now)).await, "Invalid");
    assert_eq!(answer(&app, &admin, &code(now + 1)).await, "Verified");
}

#[laravel::test(app = with_cipher)]
async fn wrong_codes_at_step_up_lock_the_sign_in(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    for wrong in wrong_codes() {
        assert_eq!(answer(&app, &admin, &wrong).await, "Invalid");
    }
    assert_eq!(answer(&app, &admin, &code(step_now())).await, "Locked");

    let challenge = password_step(&app, &admin).await;
    challenge.assert_status(200);
    code_step(&app, &challenge, &code(step_now()))
        .await
        .assert_status(429)
        .assert_guest();
}

#[laravel::test(app = with_cipher)]
async fn wrong_codes_at_sign_in_lock_step_up(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    let challenge = password_step(&app, &admin).await;
    for wrong in wrong_codes() {
        code_step(&app, &challenge, &wrong).await.assert_status(422);
    }
    assert_eq!(answer(&app, &admin, &code(step_now())).await, "Locked");
    assert_eq!(
        stored_row(&admin).await.unwrap().last_step,
        0,
        "the right code was not used"
    );
}

#[laravel::test(app = failing_decrypt)]
async fn step_up_with_a_failing_decrypt_is_an_error_not_an_answer(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    assert_eq!(answer_status(&app, &admin, &code(step_now())).await, 500);
    assert_eq!(stored_row(&admin).await.unwrap().last_step, 0);
}

#[laravel::test(app = with_cipher)]
async fn codes_tried_by_a_failing_action_still_count(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    for wrong in wrong_codes() {
        assert_eq!(failing_answer(&app, &admin, &wrong).await, "Invalid");
    }
    assert_eq!(answer(&app, &admin, &code(step_now())).await, "Locked");
}

#[laravel::test(app = with_cipher)]
async fn a_time_step_used_by_a_failing_action_stays_used(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    let now = step_now();
    // The action's transaction rolls back, and the used step with it; the panel marks it used again.
    assert_eq!(failing_answer(&app, &admin, &code(now)).await, "Verified");
    assert!(stored_row(&admin).await.unwrap().last_step >= now);
    assert_eq!(answer(&app, &admin, &code(now)).await, "Invalid");
    let challenge = password_step(&app, &admin).await;
    code_step(&app, &challenge, &code(now))
        .await
        .assert_status(422)
        .assert_guest();
}

#[laravel::test(app = database_cache)]
async fn the_database_cache_store_is_refused_inside_a_transaction(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, laravel::crypt::encrypt_string(SECRET).unwrap()).await;
    assert_eq!(answer_status(&app, &admin, &code(step_now())).await, 500);
    assert_eq!(stored_row(&admin).await.unwrap().last_step, 0, "no step used");
}

#[laravel::test(app = empty_cipher)]
async fn a_secret_that_decrypts_to_nothing_accepts_no_code(app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    let challenge = password_step(&app, &admin).await;
    // With an empty key, this would be the right code.
    code_step(&app, &challenge, &code_of("", step_now()))
        .await
        .assert_status(500)
        .assert_guest();
    assert_eq!(answer_status(&app, &admin, &code_of("", step_now())).await, 500);
    assert_eq!(stored_row(&admin).await.unwrap().last_step, 0);
}

#[laravel::test(app = with_cipher)]
async fn outside_a_panel_request_there_is_no_context_and_no_step_up(_app: Application) {
    let admin = user("admin").await;
    turn_on(&admin, sealed(&admin.id.to_string(), SECRET)).await;
    assert!(RequestContext::current().is_none());
    assert!(verify_totp(&admin, &code(step_now())).await.is_err());
    assert_eq!(stored_row(&admin).await.unwrap().last_step, 0);
    // The answer itself is typed: only `Verified` lets the caller through.
    assert_ne!(TotpVerification::Invalid, TotpVerification::Verified);
}

// ---------------------------------------------------------------------------------------------------------
// Request context.
// ---------------------------------------------------------------------------------------------------------

async fn whoami_as(app: &Application, user: &User, ip: [u8; 4], forwarded_for: Option<&str>) -> String {
    let mut request = app
        .post("/admin/_action/audited/whoami")
        .acting_as(user)
        .with_ip(ip)
        .header("x-request-id", "req-42");
    if let Some(forwarded_for) = forwarded_for {
        request = request.header("x-forwarded-for", forwarded_for);
    }
    let response = request.json(json!({})).await;
    response.assert_status(200);
    response.json()["notification"]["title"].as_str().unwrap().to_owned()
}

#[laravel::test(app = without_cipher)]
async fn an_action_sees_the_direct_client_and_ignores_forwarded_headers(app: Application) {
    let admin = user("admin").await;
    let id = admin.id;
    assert_eq!(
        whoami_as(&app, &admin, [198, 51, 100, 7], None).await,
        format!("[admin|{id}|Chủ cửa hàng|198.51.100.7|-|req-42]")
    );
    // No proxy is trusted: a client's own X-Forwarded-For changes nothing.
    assert_eq!(
        whoami_as(&app, &admin, [198, 51, 100, 7], Some("203.0.113.7:54321")).await,
        format!("[admin|{id}|Chủ cửa hàng|198.51.100.7|-|req-42]")
    );
}

#[laravel::test(app = behind_proxy)]
async fn behind_a_trusted_proxy_an_action_sees_the_forwarded_client_and_port(app: Application) {
    let admin = user("admin").await;
    let id = admin.id;
    assert_eq!(
        whoami_as(&app, &admin, [10, 0, 0, 1], Some("198.51.100.9, 203.0.113.7:54321")).await,
        format!("[admin|{id}|Chủ cửa hàng|203.0.113.7|54321|req-42]")
    );
    // The proxy wrote no port: none, never the proxy's own.
    assert_eq!(
        whoami_as(&app, &admin, [10, 0, 0, 1], Some("203.0.113.7")).await,
        format!("[admin|{id}|Chủ cửa hàng|203.0.113.7|-|req-42]")
    );
    // A peer that is not a trusted proxy: its X-Forwarded-For is dropped.
    assert_eq!(
        whoami_as(&app, &admin, [198, 51, 100, 50], Some("203.0.113.7:54321")).await,
        format!("[admin|{id}|Chủ cửa hàng|198.51.100.50|-|req-42]")
    );
}

#[laravel::test(app = behind_proxy)]
async fn create_update_and_delete_hooks_see_the_request(app: Application) {
    let admin = user("admin").await;
    let id = admin.id;
    let seen_here = format!("[admin|{id}|Chủ cửa hàng|203.0.113.7|54321|req-7]");
    let through_proxy = |request: laravel::testing::TestRequest| {
        request
            .acting_as(&admin)
            .with_ip([10, 0, 0, 1])
            .header("x-forwarded-for", "203.0.113.7:54321")
            .header("x-request-id", "req-7")
    };

    let created = through_proxy(app.post("/admin/_records/audited"))
        .json(json!({ "name": "Bánh mì" }))
        .await;
    created.assert_status(201);
    let key = created.json()["key"].as_str().unwrap().to_owned();
    let record = Category::query()
        .find(key.parse::<u64>().unwrap())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(record.name, format!("Bánh mì {seen_here}"));

    through_proxy(app.patch(format!("/admin/_records/audited/{key}")))
        .json(json!({ "name": "Bánh ngọt" }))
        .await
        .assert_status(200);
    let record = Category::query().find(record.id).await.unwrap().unwrap();
    assert_eq!(record.name, format!("Bánh ngọt {seen_here}"));

    through_proxy(app.delete(format!("/admin/_records/audited/{key}")))
        .await
        .assert_status(204);
    let names: Vec<String> = Category::query().pluck(Category::name).await.unwrap();
    assert_eq!(names, vec![format!("deleted {key} {seen_here}")]);
}
