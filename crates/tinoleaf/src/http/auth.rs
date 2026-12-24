//! `_login`, `_login/2fa`, `_logout` and `_me`. The order of `_login` is part of the contract
//! (`schema/v1/http-contract.md` §4): take an attempt by IP, by account and IP, and by account, check the password without
//! keeping a session, check `access` and `login_guard`, and only then keep the session. A browser the account has
//! signed in from before is counted by itself instead of by account ([`KnownBrowser`]). Every refusal
//! gives the same `422`, so the answer does not tell whether an account exists or may use the panel.

use std::net::IpAddr;

use laravel::auth::{Auth, Authenticatable};
use laravel::hash::Password;
use laravel::http::{IntoResponse, Json, Request, Response, StatusCode};
use laravel::rate_limit::{self, Limit};
use laravel::session::Session;
use laravel::time::ToSpan;
use laravel::validation::invalid;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::sync::Arc;

use super::known_browser::{self, KnownBrowser};
use crate::i18n::Text;
use crate::panel::{FindUser, Panel};
use crate::schema::{LoginChallengeResponse, Me};
use crate::sign_in::{ErasedSignInProvider, SignIn, SignInRequest};
use crate::two_factor::{self, TwoFactor};

/// Body of `POST {path}/_login`. Every field is optional here so that a missing one gets Tinoleaf's
/// message in the panel's language instead of the framework's English one.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct LoginInput {
    pub email: Option<String>,
    pub password: Option<Password>,
    pub remember: Option<bool>,
}

/// Logins of one account from one IP address, as in Laravel's starter kits: someone elsewhere who only
/// knows the email cannot lock its owner out.
fn account_ip_limit() -> Limit {
    Limit::per(5, 15.minutes())
}

/// Logins of one IP address (an IPv6 /64) over every account, and, counted apart, codes tried from it:
/// `attempts` is the panel's [`login_ip_limit`](Panel::login_ip_limit).
pub(crate) fn login_ip_limit(attempts: u32) -> Limit {
    Limit::per(attempts, 15.minutes())
}

/// Logins of one account from every IP address: a wide ceiling against guessing spread over many
/// addresses, high enough that one person cannot reach it by mistake.
fn account_limit() -> Limit {
    Limit::per(50, 60.minutes())
}

/// The counters by account an attempt takes from, cleared by a success: this browser's own when the account has
/// signed in from it before, and otherwise the two that every stranger shares.
fn password_counters(panel_id: &str, browser: Option<&str>, account: &str, ip: &str) -> Vec<(String, Limit)> {
    match browser {
        Some(browser) => vec![(
            format!("tinoleaf:{panel_id}:login:browser:{browser}|{account}"),
            known_browser::limit(),
        )],
        None => vec![
            (
                format!("tinoleaf:{panel_id}:login:account-ip:{account}|{ip}"),
                account_ip_limit(),
            ),
            (format!("tinoleaf:{panel_id}:login:account:{account}"), account_limit()),
        ],
    }
}

/// Body of `POST {path}/_login/2fa`: a 6-digit code from the app, or one recovery code.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct TwoFactorLoginInput {
    pub code: Option<String>,
}

/// A sign-in whose password was right, waiting for its code, kept in the session for five minutes.
#[derive(Serialize, Deserialize)]
struct PendingTwoFactor {
    user_id: Value,
    remember: bool,
    expires_at: i64,
    /// The email typed, as [`login_rate_key`] gives it.
    #[serde(default)]
    account: String,
}

/// A sign-in whose password the panel's [`SignInProvider`](crate::SignInProvider) accepted, waiting for a code,
/// kept in the session for five minutes.
#[derive(Serialize, Deserialize)]
struct PendingProviderSignIn {
    /// Whom the codes count against: the email typed, as [`login_rate_key`] gives it.
    account: String,
    pending: Value,
    expires_at: i64,
}

/// Seconds a sign-in waits for its code.
const PENDING_SECONDS: i64 = 300;

fn now() -> i64 {
    laravel::now().timestamp().as_second()
}

/// Codes tried for one account, while signing in or in
/// [`verify_totp`](crate::two_factor::verify_totp).
pub(crate) fn two_factor_limit() -> Limit {
    Limit::per(5, 5.minutes())
}

/// The counters of codes tried on the panel `panel_id`, from the address `ip` and for the account
/// `user_id`: the second step of the sign-in and `verify_totp` take from the same two.
pub(crate) fn two_factor_counters(panel_id: &str, user_id: &str, ip: IpAddr) -> (String, String) {
    (
        format!("tinoleaf:{panel_id}:2fa:ip:{}", ip_key(ip)),
        format!("tinoleaf:{panel_id}:2fa:account:{user_id}"),
    )
}

fn pending_key(panel_id: &str) -> String {
    format!("tinoleaf.{panel_id}.pending_2fa")
}

fn pending_provider_key(panel_id: &str) -> String {
    format!("tinoleaf.{panel_id}.pending_sign_in")
}

/// The counter of codes by account: this browser's own when the account has signed in from it before, and
/// otherwise `shared`.
fn code_counter(panel_id: &str, browser: Option<&str>, account: &str, shared: String) -> (String, Limit) {
    match browser {
        Some(browser) => (
            format!("tinoleaf:{panel_id}:2fa:browser:{browser}|{account}"),
            known_browser::limit(),
        ),
        None => (shared, two_factor_limit()),
    }
}

/// `two_factor`: a panel of the app offers two-step sign-in (one session serves every panel).
pub(crate) async fn login<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    two_factor: bool,
    request: Request,
) -> laravel::Result<Response> {
    let locale = panel.locale;
    let input: LoginInput = request.validate().await?;
    let email = input.email.as_deref().map(str::trim).unwrap_or_default();
    let Some(password) = input.password.filter(|password| !password.as_ref().is_empty()) else {
        if email.is_empty() {
            invalid!(email => Text::EmailRequired.get(locale), password => Text::PasswordRequired.get(locale));
        }
        invalid!(password => Text::PasswordRequired.get(locale));
    };
    if email.is_empty() {
        invalid!(email => Text::EmailRequired.get(locale));
    }
    // Attempts are taken before the password check, atomically, so parallel requests cannot all pass
    // a read-only check before any failure is counted. A refusal keeps them all; a success clears the
    // account's (the IP's stays taken: the framework does not export giving one back).
    let account = login_rate_key(email);
    let ip = ip_key(request.ip());
    let by_ip = format!("tinoleaf:{}:login:ip:{ip}", panel.id);
    let browser = KnownBrowser::id_for(&panel.id, &request, &account);
    let by_account = password_counters(&panel.id, browser.as_deref(), &account, &ip);
    rate_limit::attempt(&by_ip, login_ip_limit(panel.login_ip_limit)).await??;
    for (counter, limit) in &by_account {
        rate_limit::attempt(counter, *limit).await??;
    }

    if let Some(provider) = &panel.sign_in {
        let request = SignInRequest::new(request);
        let session = request.session()?;
        let before = session.all();
        let answer = provider.password(email, &password, &request).await;
        let answer = settle(&panel, session, &before, answer)?;
        if let SignIn::Refused(text) = answer {
            invalid!(email => text.unwrap_or_else(|| Text::LoginFailed.get(locale).to_owned()));
        }
        clear(&by_account).await?;
        let expires_at = now() + PENDING_SECONDS;
        return go_on(&auth, &panel, &request, answer, account, expires_at).await;
    }

    // The email as typed (trimmed): the app's users table decides how case is compared.
    let user = auth.validate(email, &password).await?;
    let Some(user) = user.filter(|user| panel.allows(user) && panel.passes_login_guard(user)) else {
        invalid!(email => Text::LoginFailed.get(locale));
    };
    clear(&by_account).await?;
    let remember = input.remember.unwrap_or(false);
    if two_factor && TwoFactor::enabled(&auth_id_text(&user)?).await?.is_some() {
        // Not signed in yet: a new session id, and the sign-in waits in it for the code.
        let session = request.session()?;
        session.regenerate()?;
        session.put(
            &pending_key(&panel.id),
            PendingTwoFactor {
                user_id: serde_json::to_value(user.auth_id())?,
                remember,
                expires_at: now() + PENDING_SECONDS,
                account,
            },
        );
        return Ok(Json(LoginChallengeResponse {
            two_factor_required: true,
        })
        .into_response());
    }
    // A new session id (no fixation); the remember cookie only when asked for.
    auth.login(&user).remember(remember).await?;
    let known = KnownBrowser::cookie(&panel.id, &panel.path, &request, &account)?;
    Ok(StatusCode::NO_CONTENT.into_response().with_cookie(known))
}

async fn clear(counters: &[(String, Limit)]) -> laravel::Result<()> {
    for (counter, _) in counters {
        rate_limit::clear(counter).await?;
    }
    Ok(())
}

/// The provider's answer, refused when the panel does not let its user in. A refusal or an error undoes what the
/// provider wrote to the session.
fn settle<U: Authenticatable>(
    panel: &Panel<U>,
    session: &Session,
    before: &Map<String, Value>,
    answer: laravel::Result<SignIn<U>>,
) -> laravel::Result<SignIn<U>> {
    let answer = answer.map(|answer| match answer {
        SignIn::User(user) if !(panel.allows(&user) && panel.passes_login_guard(&user)) => SignIn::Refused(None),
        answer => answer,
    });
    if matches!(answer, Ok(SignIn::Refused(_)) | Err(_)) {
        for key in session.all().keys().filter(|key| !before.contains_key(*key)) {
            session.forget(key);
        }
        for (key, value) in before {
            session.put(key, value);
        }
    }
    answer
}

/// Signs in the user the provider gave, or keeps its `pending` until `expires_at` and asks for a code, with the
/// provider's cookies. Either way the session gets a new id and keeps its data.
async fn go_on<U: Authenticatable>(
    auth: &Auth<U>,
    panel: &Panel<U>,
    request: &SignInRequest,
    answer: SignIn<U>,
    account: String,
    expires_at: i64,
) -> laravel::Result<Response> {
    let session = request.session()?;
    let key = pending_provider_key(&panel.id);
    let response = match answer {
        SignIn::User(user) => {
            session.forget(&key);
            // Never remembered: the cookie would sign the user in again without asking the provider.
            auth.login(&user).await?;
            request.with_cookie(KnownBrowser::cookie(&panel.id, &panel.path, request, &account)?);
            StatusCode::NO_CONTENT.into_response()
        }
        SignIn::TwoFactor(pending) => {
            session.regenerate()?;
            session.put(
                &key,
                PendingProviderSignIn {
                    account,
                    pending,
                    expires_at,
                },
            );
            Json(LoginChallengeResponse {
                two_factor_required: true,
            })
            .into_response()
        }
        SignIn::Refused(_) => return Err(laravel::Error::msg("Tinoleaf: a refused sign-in cannot go on")),
    };
    Ok(request.send_cookies(response))
}

/// The second step of a sign-in the panel's provider checks. The code is counted as in [`login_two_factor`],
/// against the email typed at the first step, before the provider is called.
pub(crate) async fn provider_two_factor<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    provider: Arc<dyn ErasedSignInProvider<U>>,
    request: Request,
) -> laravel::Result<Response> {
    let locale = panel.locale;
    let input: TwoFactorLoginInput = request.validate().await?;
    let request = SignInRequest::new(request);
    let session = request.session()?;
    let key = pending_provider_key(&panel.id);
    let Some(waiting) = session
        .get::<PendingProviderSignIn>(&key)
        .filter(|waiting| waiting.expires_at > now())
    else {
        session.forget(&key);
        invalid!(code => Text::TwoFactorExpired.get(locale));
    };
    let code = input.code.as_deref().map(str::trim).unwrap_or_default();
    if code.is_empty() {
        invalid!(code => Text::TwoFactorCodeRequired.get(locale));
    }
    let (by_ip, shared) = two_factor_counters(&panel.id, &waiting.account, request.ip());
    let browser = KnownBrowser::id_for(&panel.id, &request, &waiting.account);
    let by_account = code_counter(&panel.id, browser.as_deref(), &waiting.account, shared);
    take_code_attempt(&panel, session, &key, &by_ip, &by_account).await?;

    let before = session.all();
    let answer = provider.two_factor(waiting.pending, code, &request).await;
    let accepted = matches!(answer, Ok(SignIn::User(_)));
    let answer = settle(&panel, session, &before, answer)?;
    if let SignIn::Refused(text) = answer {
        if accepted {
            // The code was right, but the panel does not let the user in: sign in again.
            session.forget(&key);
            invalid!(code => Text::TwoFactorExpired.get(locale));
        }
        invalid!(code => text.unwrap_or_else(|| Text::TwoFactorCodeWrong.get(locale).to_owned()));
    }
    if accepted {
        rate_limit::clear(&by_account.0).await?;
    }
    go_on(&auth, &panel, &request, answer, waiting.account, waiting.expires_at).await
}

/// Takes one try of a code from the address and the account. Past either limit the sign-in waiting under `key`
/// is dropped, and the password is asked again.
async fn take_code_attempt<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    session: &Session,
    key: &str,
    by_ip: &str,
    (by_account, account_limit): &(String, Limit),
) -> laravel::Result<()> {
    for (counter, limit) in [
        (by_ip, login_ip_limit(panel.login_ip_limit)),
        (by_account.as_str(), *account_limit),
    ] {
        if let Err(refused) = rate_limit::attempt(counter, limit).await? {
            session.forget(key);
            return Err(refused.into());
        }
    }
    Ok(())
}

/// The second step of a sign-in: a code from the app (each time step once) or a recovery code (each once).
/// Five tries per account in five minutes (a browser it has signed in from has its own count), and
/// `login_ip_limit` per IP address in fifteen; past them the waiting sign-in is dropped and the password is asked again. `access` and `login_guard` are checked again, since the user may have been
/// locked in between.
pub(crate) async fn login_two_factor<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    find_user: FindUser<U>,
    request: Request,
) -> laravel::Result<Response> {
    let locale = panel.locale;
    let input: TwoFactorLoginInput = request.validate().await?;
    let session = request.session()?.clone();
    let key = pending_key(&panel.id);
    let Some(pending) = session
        .get::<PendingTwoFactor>(&key)
        .filter(|pending| pending.expires_at > now())
    else {
        session.forget(&key);
        invalid!(code => Text::TwoFactorExpired.get(locale));
    };
    let code = input.code.as_deref().map(str::trim).unwrap_or_default();
    if code.is_empty() {
        invalid!(code => Text::TwoFactorCodeRequired.get(locale));
    }
    let user_id = match &pending.user_id {
        Value::String(id) => id.clone(),
        other => other.to_string(),
    };
    let (by_ip, shared) = two_factor_counters(&panel.id, &user_id, request.ip());
    let browser = KnownBrowser::id_for(&panel.id, &request, &pending.account);
    let by_account = code_counter(&panel.id, browser.as_deref(), &user_id, shared);
    take_code_attempt(&panel, &session, &key, &by_ip, &by_account).await?;

    let user = find_user(pending.user_id)
        .await?
        .filter(|user| panel.allows(user) && panel.passes_login_guard(user));
    // Gone, locked, or two-step sign-in turned off since the password: sign in again.
    let (Some(user), Some(row)) = (user, TwoFactor::enabled(&user_id).await?) else {
        session.forget(&key);
        invalid!(code => Text::TwoFactorExpired.get(locale));
    };
    let accepted = if two_factor::is_recovery_code(code) {
        row.use_recovery_code(code).await?
    } else {
        match row.matching_step(panel.totp_cipher.as_deref(), code).await? {
            Some(step) => row.use_step(step).await?,
            None => false,
        }
    };
    if !accepted {
        invalid!(code => Text::TwoFactorCodeWrong.get(locale));
    }
    session.forget(&key);
    rate_limit::clear(&by_account.0).await?;
    auth.login(&user).remember(pending.remember).await?;
    let known = KnownBrowser::cookie(&panel.id, &panel.path, &request, &pending.account)?;
    Ok(StatusCode::NO_CONTENT.into_response().with_cookie(known))
}

/// The account a sign-in attempt counts against: the email in compatibility form, without marks, in lower
/// case. `ADMIN@x`, `ádmin@x`, `a\u{301}dmin@x` and full-width `ａｄｍｉｎ@x` share one counter: a users table
/// whose collation ignores case, accents and width (MySQL `utf8mb4_0900_ai_ci`) finds one user for all of
/// them, so separate counters would multiply the guesses allowed.
pub(crate) fn login_rate_key(email: &str) -> String {
    let decomposed = icu_normalizer::DecomposingNormalizerBorrowed::new_nfkd().normalize(email);
    // Combining marks outside U+0300..U+036F (which `fold` drops itself).
    let marks = [
        '\u{1AB0}'..='\u{1AFF}',
        '\u{1DC0}'..='\u{1DFF}',
        '\u{20D0}'..='\u{20FF}',
        '\u{FE20}'..='\u{FE2F}',
    ];
    let kept: String = decomposed
        .chars()
        .filter(|c| !marks.iter().any(|range| range.contains(c)))
        .collect();
    crate::search::fold(&kept)
}

/// The address an IP counter is kept for: an IPv4 address, or the /64 of an IPv6 one, since one
/// machine usually holds a whole /64.
pub(crate) fn ip_key(ip: IpAddr) -> String {
    match ip {
        IpAddr::V4(v4) => v4.to_string(),
        IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => v4.to_string(),
            None => {
                let [a, b, c, d, ..] = v6.segments();
                format!("{a:x}:{b:x}:{c:x}:{d:x}::/64")
            }
        },
    }
}

/// Signs out, clears the session and gives it a new id and CSRF token. Open to guests: it changes
/// nothing they could use. The panel's provider hears of it first, while the session still has its data; an
/// error there does not keep the user signed in.
pub(crate) async fn logout<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<Response> {
    let request = SignInRequest::new(request);
    if let Some(provider) = &panel.sign_in
        && let Some(user) = auth.user().await?
        && let Err(error) = provider.signed_out(&user, &request).await
    {
        laravel::report(error.context(format!(
            "Tinoleaf panel `{}`: signed_out of the sign-in provider",
            panel.id
        )));
    }
    auth.logout().await?;
    Ok(request.send_cookies(StatusCode::NO_CONTENT.into_response()))
}

pub(crate) async fn me<U: Authenticatable + Serialize>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
) -> laravel::Result<Json<Me>> {
    let user = auth
        .user()
        .await?
        .ok_or_else(|| laravel::abort_with(401, "Unauthenticated."))?;
    let mut me = describe(&user)?;
    // One line, as the account menu shows it; an empty one is left out.
    me.roles = panel
        .user_roles
        .and_then(|roles| roles(&user))
        .filter(|roles| !roles.trim().is_empty());
    Ok(Json(me))
}

/// `id` is the auth id as text; `email` the login field; `name` the `name` field, else the email.
pub(crate) fn describe<U: Authenticatable + Serialize>(user: &U) -> laravel::Result<Me> {
    let id = auth_id_text(user)?;
    let fields = serde_json::to_value(user)?;
    let text = |name: &str| fields.get(name).and_then(Value::as_str).map(str::to_owned);
    let email = text(U::LOGIN_FIELD).unwrap_or_default();
    let name = text("name").unwrap_or_else(|| email.clone());
    Ok(Me {
        id,
        name,
        email,
        roles: None,
    })
}

/// The user's auth id as text (`12`, `"ab"` → `ab`), for `_me` and per-user counters.
pub(crate) fn auth_id_text<U: Authenticatable>(user: &U) -> laravel::Result<String> {
    Ok(match serde_json::to_value(user.auth_id())? {
        Value::String(id) => id,
        other => other.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::{ip_key, login_rate_key};

    #[test]
    fn spellings_of_one_email_give_one_rate_key() {
        for email in [
            "admin@tino.vn",
            "ADMIN@TINO.VN",
            "\u{e1}dmin@tino.vn",
            "a\u{301}dmin@tino.vn",
            "\u{ff41}\u{ff44}\u{ff4d}\u{ff49}\u{ff4e}@tino.vn",
            "\u{1ea0}DMIN@tino.vn",
        ] {
            assert_eq!(login_rate_key(email), "admin@tino.vn", "{email:?}");
        }
        assert_eq!(login_rate_key("\u{111}\u{1ea1}t@x.vn"), "dat@x.vn");
        assert_ne!(login_rate_key("admin2@tino.vn"), login_rate_key("admin@tino.vn"));
    }

    #[test]
    fn ip_counters_cover_an_ipv6_64() {
        assert_eq!(ip_key("203.0.113.7".parse().unwrap()), "203.0.113.7");
        assert_eq!(ip_key("::ffff:203.0.113.7".parse().unwrap()), "203.0.113.7");
        assert_eq!(ip_key("2001:db8:1:2:aaaa::1".parse().unwrap()), "2001:db8:1:2::/64");
        assert_eq!(ip_key("2001:db8:1:2:bbbb::9".parse().unwrap()), "2001:db8:1:2::/64");
    }
}
