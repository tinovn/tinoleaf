//! A browser an account has signed in from is counted by itself, so that no one else can use its attempts up
//! (`schema/v1/http-contract.md` §4).

mod common;

use common::{TestRenderer, User, panel, user};
use laravel::hash::Password;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use laravel::time::ToSpan;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

const KNOWN: &str = "tinoleaf_admin_known";
const OFFICE: [u8; 4] = [203, 0, 113, 5];

/// Asks for a code after the password "with code".
struct Elsewhere;

impl SignInProvider<User> for Elsewhere {
    async fn password(&self, email: &str, password: &Password, _: &SignInRequest) -> laravel::Result<SignIn<User>> {
        Ok(match password.as_str() {
            "with code" => SignIn::TwoFactor(json!({ "email": email })),
            _ => SignIn::Refused(None),
        })
    }

    async fn two_factor(&self, pending: Value, code: &str, _: &SignInRequest) -> laravel::Result<SignIn<User>> {
        let email = pending["email"].as_str().unwrap();
        let user = User::query().filter(User::email.eq(email)).first().await?;
        Ok(user
            .filter(|_| code == "123456")
            .map_or(SignIn::Refused(None), SignIn::User))
    }
}

fn with_provider() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| panel().sign_in(Elsewhere));
    common::configure_with(provider).create()
}

/// One try from the browser that holds `cookies`, or from one that holds none.
async fn attempt(
    app: &Application,
    email: &str,
    password: &str,
    ip: [u8; 4],
    cookies: Option<&TestResponse>,
) -> TestResponse {
    let mut request = app.post("/admin/_login").with_ip(ip);
    if let Some(cookies) = cookies {
        let known = cookies.cookie(KNOWN).unwrap();
        request = request.cookie(KNOWN, known);
    }
    request.json(json!({ "email": email, "password": password })).await
}

async fn signed_in(app: &Application, user: &User) -> TestResponse {
    let answer = attempt(app, &user.email, "password", OFFICE, None).await;
    answer.assert_status(204);
    answer
}

#[laravel::test(app = common::create)]
async fn a_stranger_cannot_use_up_the_attempts_of_a_known_browser(app: Application) {
    let owner = user("admin").await;
    let browser = signed_in(&app, &owner).await;

    // A colleague behind the same address, then someone with ten more addresses.
    for host in 5..=15 {
        for _ in 0..5 {
            attempt(&app, &owner.email, "wrong", [203, 0, 113, host], None).await;
        }
    }
    let elsewhere = [198, 51, 100, 7];
    attempt(&app, &owner.email, "password", elsewhere, None)
        .await
        .assert_status(429);
    attempt(&app, &owner.email, "password", OFFICE, Some(&browser))
        .await
        .assert_status(204);
    // It moves between networks with its count.
    attempt(&app, &owner.email, "password", elsewhere, Some(&browser))
        .await
        .assert_status(204);
    // The owner's sign-in gave the stranger no fresh attempts.
    attempt(&app, &owner.email, "password", elsewhere, None)
        .await
        .assert_status(429);
}

#[laravel::test(app = common::create)]
async fn a_known_browser_has_ten_wrong_passwords_of_its_own(app: Application) {
    let owner = user("admin").await;
    let browser = signed_in(&app, &owner).await;
    for _ in 0..10 {
        attempt(&app, &owner.email, "wrong", OFFICE, Some(&browser))
            .await
            .assert_status(422);
    }
    attempt(&app, &owner.email, "password", OFFICE, Some(&browser))
        .await
        .assert_status(429);
    // They were not taken from the others.
    attempt(&app, &owner.email, "password", OFFICE, None)
        .await
        .assert_status(204);
}

#[laravel::test(app = common::create)]
async fn a_browser_is_known_only_to_the_accounts_that_signed_in_from_it(app: Application) {
    let (owner, other) = (user("admin").await, user("admin").await);
    let browser = signed_in(&app, &owner).await;
    for _ in 0..5 {
        attempt(&app, &other.email, "wrong", OFFICE, Some(&browser))
            .await
            .assert_status(422);
    }
    attempt(&app, &other.email, "password", OFFICE, Some(&browser))
        .await
        .assert_status(429);
}

#[laravel::test(app = common::create)]
async fn the_limit_by_address_still_applies(app: Application) {
    let owner = user("admin").await;
    let browser = signed_in(&app, &owner).await;
    for turn in 1..20 {
        attempt(&app, &format!("nobody{turn}@example.com"), "wrong", OFFICE, None).await;
    }
    attempt(&app, &owner.email, "password", OFFICE, Some(&browser))
        .await
        .assert_status(429);
}

/// Neither an answer without the cookie nor the cookie itself says anything about an account.
#[laravel::test(app = common::create)]
async fn only_a_finished_sign_in_sends_the_cookie_and_no_one_can_read_it(app: Application) {
    let (owner, customer) = (user("admin").await, user("customer").await);
    for (email, password) in [
        (owner.email.as_str(), "wrong"),
        ("nobody@example.com", "wrong"),
        (customer.email.as_str(), "password"),
    ] {
        attempt(&app, email, password, OFFICE, None)
            .await
            .assert_status(422)
            .assert_cookie_missing(KNOWN);
    }

    let browser = signed_in(&app, &owner).await;
    let sent: Vec<_> = browser.headers().get_all("set-cookie").iter().collect();
    let sent = sent
        .iter()
        .find_map(|line| line.to_str().ok().filter(|line| line.starts_with(KNOWN)));
    let sent = sent.unwrap();
    for part in ["HttpOnly", "SameSite=Lax", "Path=/admin", "Max-Age=15552000"] {
        assert!(sent.contains(part), "{part} in {sent}");
    }
    // The test client decrypts; the browser gets this line.
    let value: Value = serde_json::from_str(&browser.cookie(KNOWN).unwrap()).unwrap();
    assert!(!sent.contains(value["id"].as_str().unwrap()));
    assert!(!value.to_string().contains(&owner.email));
}

#[laravel::test(app = common::create)]
async fn a_cookie_someone_made_up_is_ignored(app: Application) {
    let owner = user("admin").await;
    let real = signed_in(&app, &owner).await.cookie(KNOWN).unwrap();
    for _ in 0..5 {
        attempt(&app, &owner.email, "wrong", OFFICE, None).await;
    }
    for made_up in [real.as_str(), "x", "{}"] {
        app.post("/admin/_login")
            .with_ip(OFFICE)
            .header("cookie", format!("{KNOWN}={made_up}"))
            .json(json!({ "email": owner.email, "password": "password" }))
            .await
            .assert_status(429);
    }
}

#[laravel::test(app = common::create)]
async fn a_browser_remembers_its_last_five_accounts_for_180_days(app: Application) {
    let mut people = Vec::new();
    for _ in 0..6 {
        people.push(user("admin").await);
    }
    let mut browser = signed_in(&app, &people[0]).await;
    for (turn, person) in people.iter().enumerate().skip(1) {
        let turn = u8::try_from(turn).unwrap();
        browser = attempt(&app, &person.email, "password", [203, 0, 113, turn], Some(&browser)).await;
        browser.assert_status(204);
    }
    let blocked = async |person: &User| {
        for _ in 0..5 {
            attempt(&app, &person.email, "wrong", [198, 51, 100, 1], None).await;
        }
        let answer = attempt(&app, &person.email, "password", [198, 51, 100, 1], Some(&browser)).await;
        answer.status().as_u16() == 429
    };
    assert!(blocked(&people[0]).await, "the oldest of six is forgotten");
    assert!(!blocked(&people[1]).await);
    app.travel(181.days());
    assert!(
        blocked(&people[5]).await,
        "a copied cookie does not outlive its 180 days"
    );
}

#[laravel::test(app = with_provider)]
async fn codes_are_counted_by_browser_too(app: Application) {
    let owner = user("admin").await;
    let code = async |after: &TestResponse, known: Option<&TestResponse>, code: &str| {
        let mut request = app.post("/admin/_login/2fa").with_ip(OFFICE).with_cookies_from(after);
        if let Some(known) = known {
            request = request.cookie(KNOWN, known.cookie(KNOWN).unwrap());
        }
        request.json(json!({ "code": code })).await
    };
    let waiting = attempt(&app, &owner.email, "with code", OFFICE, None).await;
    waiting.assert_ok().assert_cookie_missing(KNOWN);
    let browser = code(&waiting, None, "123456").await;
    browser.assert_status(204).assert_cookie_present(KNOWN);

    // Someone who has the password but not the codes uses up the five that strangers share.
    let stranger = attempt(&app, &owner.email, "with code", OFFICE, None).await;
    for _ in 0..5 {
        code(&stranger, None, "000000").await.assert_status(422);
    }
    code(&stranger, None, "123456").await.assert_status(429);

    let again = attempt(&app, &owner.email, "with code", OFFICE, Some(&browser)).await;
    for _ in 0..9 {
        code(&again, Some(&browser), "000000").await.assert_status(422);
    }
    code(&again, Some(&browser), "123456").await.assert_status(204);
}
