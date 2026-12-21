//! `_login`, `_login/2fa`, `_logout` and `_me`. The order of `_login` is part of the contract
//! (`schema/v1/http-contract.md` §4): take an attempt by IP, by account and IP, and by account, check the password without
//! keeping a session, check `access` and `login_guard`, and only then keep the session. Every refusal
//! gives the same `422`, so the answer does not tell whether an account exists or may use the panel.

use std::net::IpAddr;

use laravel::auth::{Auth, Authenticatable};
use laravel::hash::Password;
use laravel::http::{IntoResponse, Json, Request, Response, StatusCode};
use laravel::rate_limit::{self, Limit};
use laravel::time::{Timestamp, ToSpan};
use laravel::validation::invalid;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Arc;

use crate::i18n::Text;
use crate::panel::{FindUser, Panel};
use crate::schema::{LoginChallengeResponse, Me};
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

/// Logins of one IP address (an IPv6 /64) over every account.
fn ip_limit() -> Limit {
    Limit::per(20, 15.minutes())
}

/// Logins of one account from every IP address: a wide ceiling against guessing spread over many
/// addresses, high enough that one person cannot reach it by mistake.
fn account_limit() -> Limit {
    Limit::per(50, 60.minutes())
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
}

/// Codes tried for one account, or from one IP address, while signing in or in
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
    let by_account_ip = format!("tinoleaf:{}:login:account-ip:{account}|{ip}", panel.id);
    let by_account = format!("tinoleaf:{}:login:account:{account}", panel.id);
    rate_limit::attempt(&by_ip, ip_limit()).await??;
    rate_limit::attempt(&by_account_ip, account_ip_limit()).await??;
    rate_limit::attempt(&by_account, account_limit()).await??;

    // The email as typed (trimmed): the app's users table decides how case is compared.
    let user = auth.validate(email, &password).await?;
    let Some(user) = user.filter(|user| panel.allows(user) && panel.passes_login_guard(user)) else {
        invalid!(email => Text::LoginFailed.get(locale));
    };
    rate_limit::clear(&by_account_ip).await?;
    rate_limit::clear(&by_account).await?;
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
                expires_at: Timestamp::now().as_second() + 300,
            },
        );
        return Ok(Json(LoginChallengeResponse {
            two_factor_required: true,
        })
        .into_response());
    }
    // A new session id (no fixation); the remember cookie only when asked for.
    auth.login(&user).remember(remember).await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

/// The second step of a sign-in: a code from the app (each time step once) or a recovery code (each once).
/// Five tries per account and per IP address in five minutes; past them the waiting sign-in is dropped and
/// the password is asked again. `access` and `login_guard` are checked again, since the user may have been
/// locked in between.
pub(crate) async fn login_two_factor<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    find_user: FindUser<U>,
    request: Request,
) -> laravel::Result<StatusCode> {
    let locale = panel.locale;
    let input: TwoFactorLoginInput = request.validate().await?;
    let session = request.session()?.clone();
    let key = pending_key(&panel.id);
    let Some(pending) = session
        .get::<PendingTwoFactor>(&key)
        .filter(|pending| pending.expires_at > Timestamp::now().as_second())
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
    let (by_ip, by_account) = two_factor_counters(&panel.id, &user_id, request.ip());
    for counter in [&by_ip, &by_account] {
        if let Err(refused) = rate_limit::attempt(counter, two_factor_limit()).await? {
            session.forget(&key);
            return Err(refused.into());
        }
    }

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
    rate_limit::clear(&by_account).await?;
    auth.login(&user).remember(pending.remember).await?;
    Ok(StatusCode::NO_CONTENT)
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
/// nothing they could use.
pub(crate) async fn logout<U: Authenticatable>(auth: Auth<U>) -> laravel::Result<StatusCode> {
    auth.logout().await?;
    Ok(StatusCode::NO_CONTENT)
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
