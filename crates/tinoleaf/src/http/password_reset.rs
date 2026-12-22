//! `_forgot-password` and `_reset-password`, for a panel with
//! [`Panel::password_reset`](crate::Panel::password_reset) (`schema/v1/http-contract.md` §4).
//!
//! `_forgot-password` gives the same `200` whatever the email, so it never tells whether an account exists.
//! The cache keeps only an HMAC of the token, the link starts with `APP_URL` (never the request's `Host`),
//! a token works once, and a reset never signs anyone in, so two-step sign-in still applies.

use std::fmt::Write as _;
use std::sync::Arc;

use data_encoding::{BASE64URL_NOPAD, HEXLOWER};
use hmac::{Hmac, KeyInit, Mac};
use laravel::auth::Authenticatable;
use laravel::hash::{MAX_PASSWORD_BYTES, Password};
use laravel::http::{Json, Request};
use laravel::mail::{self, Address, Message};
use laravel::rate_limit::{self, Limit};
use laravel::time::{Timestamp, ToSpan};
use laravel::validation::invalid;
use serde::{Deserialize, Serialize};
use sha2::Sha256;

use super::auth::{auth_id_text, describe, ip_key, login_rate_key};
use super::profile::delete_stored_sessions;
use super::support::not_found;
use crate::i18n::{Text, password_reset_mail};
use crate::panel::Panel;
use crate::password_reset::PasswordResetSetup;
use crate::schema::{ActionResult, Locale, Notification, NotificationStatus};

/// Body of `POST {path}/_forgot-password`. Optional here so that a missing email gets Tinoleaf's message.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct ForgotPasswordInput {
    pub email: Option<String>,
}

/// Body of `POST {path}/_reset-password`.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct ResetPasswordInput {
    pub email: Option<String>,
    pub token: Option<String>,
    pub password: Option<Password>,
    pub password_confirmation: Option<Password>,
}

/// What the cache keeps for a link: the HMAC of the token (hex) and when it was made (Unix seconds).
#[derive(Serialize, Deserialize)]
struct Entry {
    hash: String,
    created: i64,
}

/// Random bytes of a token, written as 43 base64url characters.
const TOKEN_BYTES: usize = 32;
/// A new link for the same account waits this long after the last one; the answer stays the same.
const RESEND_SECONDS: i64 = 60;
/// Length of a new remember token, as the framework makes them.
const REMEMBER_TOKEN_LENGTH: usize = 60;

/// Links asked for from one IP address (an IPv6 /64).
fn forgot_ip_limit() -> Limit {
    Limit::per(10, 15.minutes())
}

/// Links asked for one email, whoever asks.
fn forgot_email_limit() -> Limit {
    Limit::per(3, 15.minutes())
}

/// Resets tried from one IP address, and for one email.
fn reset_limit() -> Limit {
    Limit::per(5, 15.minutes())
}

fn entry_key(panel_id: &str, user_id: &str) -> String {
    format!("tinoleaf:pwd_reset:{panel_id}:{user_id}")
}

/// `POST {path}/_forgot-password`: sends a link when the email belongs to a user who may use the panel and no
/// link went out in the last minute. Every other case answers the same.
pub(crate) async fn forgot<U: Authenticatable + Serialize>(
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<Json<ActionResult>> {
    let Some(setup) = panel.password_reset.clone() else {
        return Err(not_found());
    };
    // The same 500 for every email while the key is missing: no token is made or checked without it.
    app_key()?;
    let locale = panel.locale;
    let input: ForgotPasswordInput = request.validate().await?;
    let email = input.email.as_deref().map(str::trim).unwrap_or_default();
    if email.is_empty() {
        invalid!(email => Text::EmailRequired.get(locale));
    }
    if !plausible_email(email) {
        invalid!(email => Text::EmailInvalid.get(locale));
    }
    let ip = ip_key(request.ip());
    let account = login_rate_key(email);
    rate_limit::attempt(&format!("tinoleaf:{}:pwd_forgot:ip:{ip}", panel.id), forgot_ip_limit()).await??;
    rate_limit::attempt(
        &format!("tinoleaf:{}:pwd_forgot:email:{account}", panel.id),
        forgot_email_limit(),
    )
    .await??;

    // The email as typed, as `_login` looks it up: the app's users table decides how case is compared.
    let user = (setup.users.find_for_login)(email.to_owned())
        .await?
        .filter(|user| panel.allows(user) && panel.passes_login_guard(user));
    if let Some(user) = user
        && let Err(error) = send_link(&panel, &setup, user).await
    {
        // Only an existing account gets this far: the answer must not change.
        laravel::report(error.context(format!("Tinoleaf panel `{}`: sending a password reset link", panel.id)));
    }
    Ok(Json(notice(locale, Text::ResetLinkSent)))
}

/// Makes a token, keeps its HMAC, and sends the link to the email the account has (not the one typed).
async fn send_link<U: Authenticatable + Serialize>(
    panel: &Panel<U>,
    setup: &PasswordResetSetup<U>,
    user: U,
) -> laravel::Result<()> {
    let email = describe(&user)?.email;
    if email.is_empty() {
        return Ok(());
    }
    let key = entry_key(&panel.id, &auth_id_text(&user)?);
    let now = Timestamp::now().as_second();
    if let Some(entry) = laravel::cache::get::<Entry>(&key).await?
        && now - entry.created < RESEND_SECONDS
    {
        return Ok(());
    }
    let mut bytes = [0_u8; TOKEN_BYTES];
    getrandom::fill(&mut bytes).map_err(|error| laravel::Error::msg(format!("no random bytes: {error}")))?;
    let token = BASE64URL_NOPAD.encode(&bytes);
    let hash = HEXLOWER.encode(&signature(&panel.id, &token, &email)?.finalize().into_bytes());
    let ttl = setup.config.ttl_minutes;
    laravel::cache::put(&key, Entry { hash, created: now }, i64::from(ttl).minutes()).await?;

    let config = laravel::config();
    let base = setup.config.base_url.as_deref().unwrap_or(config.app.url.as_str());
    let url = format!(
        "{}{}/reset-password?token={token}&email={}",
        base.trim_end_matches('/'),
        panel.path,
        encode_component(&email)
    );
    let sent = match &setup.config.send_using {
        Some(send) => send(user, url).await,
        None => {
            let (subject, body) = password_reset_mail(panel.locale, &panel.brand.name, &email, ttl, &url);
            mail::to(Address::new(email)).send_background(Message::new().subject(subject).text(body))
        }
    };
    if let Err(error) = sent {
        if let Err(forget) = laravel::cache::forget(&key).await {
            laravel::report(forget.context("Tinoleaf: deleting an unsent password reset token"));
        }
        return Err(error);
    }
    Ok(())
}

/// `POST {path}/_reset-password`: a new password for the account of a link that is still valid. Every kind of
/// bad link gives one `422` on `token`. Never signs in.
pub(crate) async fn reset<U: Authenticatable + Serialize>(
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<Json<ActionResult>> {
    let Some(setup) = panel.password_reset.clone() else {
        return Err(not_found());
    };
    app_key()?;
    let locale = panel.locale;
    let min = setup.config.min_length(panel.profile.as_ref());
    let input: ResetPasswordInput = request.validate().await?;
    let Some(new) = input.password.filter(|password| !password.as_ref().is_empty()) else {
        invalid!(password => Text::NewPasswordRequired.get(locale));
    };
    if u32::try_from(new.as_ref().chars().count()).unwrap_or(u32::MAX) < min {
        invalid!(password => Text::NewPasswordTooShort.get(locale).replace(":min", &min.to_string()));
    }
    if new.as_ref().len() > MAX_PASSWORD_BYTES {
        invalid!(password => Text::NewPasswordTooLong.get(locale));
    }
    if input.password_confirmation.as_ref().map(AsRef::as_ref) != Some(new.as_ref()) {
        invalid!(password_confirmation => Text::PasswordConfirmationMismatch.get(locale));
    }

    let email = input.email.as_deref().map(str::trim).unwrap_or_default();
    let token = input.token.as_deref().map(str::trim).unwrap_or_default();
    // Taken before the token is checked, atomically, so parallel guesses cannot all pass.
    let by_ip = format!("tinoleaf:{}:pwd_reset:ip:{}", panel.id, ip_key(request.ip()));
    let by_email = format!("tinoleaf:{}:pwd_reset:email:{}", panel.id, login_rate_key(email));
    rate_limit::attempt(&by_ip, reset_limit()).await??;
    rate_limit::attempt(&by_email, reset_limit()).await??;

    if email.is_empty() || !(32..=128).contains(&token.len()) {
        invalid!(token => Text::ResetLinkInvalid.get(locale));
    }
    // Locked or moved out of the panel since the link went out: the link no longer works.
    let user = (setup.users.find_for_login)(email.to_owned())
        .await?
        .filter(|user| panel.allows(user) && panel.passes_login_guard(user));
    let Some(user) = user else {
        invalid!(token => Text::ResetLinkInvalid.get(locale));
    };
    let user_id = auth_id_text(&user)?;
    let key = entry_key(&panel.id, &user_id);
    let Some(entry) = laravel::cache::get::<Entry>(&key).await? else {
        invalid!(token => Text::ResetLinkInvalid.get(locale));
    };
    let stored = HEXLOWER.decode(entry.hash.as_bytes()).unwrap_or_default();
    // `verify_slice` compares in constant time.
    if signature(&panel.id, token, &describe(&user)?.email)?
        .verify_slice(&stored)
        .is_err()
    {
        invalid!(token => Text::ResetLinkInvalid.get(locale));
    }
    // Of the requests that checked the token, only the one that deletes it goes on.
    if !laravel::cache::forget(&key).await? {
        invalid!(token => Text::ResetLinkInvalid.get(locale));
    }

    let hash = laravel::hash::make(&new).await?;
    let user_json = serde_json::to_value(user.auth_id())?;
    // The new hash ends every session and remember cookie of the user (the framework signs both with it).
    (setup.users.update_password)(user.clone(), hash).await?;
    (setup.users.update_remember_token)(user, laravel::str::random(REMEMBER_TOKEN_LENGTH)).await?;
    delete_stored_sessions(user_json).await?;
    rate_limit::clear(&by_email).await?;
    Ok(Json(notice(locale, Text::PasswordResetDone)))
}

/// HMAC-SHA256 with `APP_KEY` of `panel_id \n token \n email`, the email in the form login counters use.
/// `APP_KEY`, which signs reset links: an error while it is missing or shorter than 32 characters. The boot
/// refuses a short key but lets a missing one through, so that `key:generate` can still run.
fn app_key() -> laravel::Result<String> {
    let key = laravel::config().app.key.clone().unwrap_or_default();
    if key.chars().count() < 32 {
        return Err(laravel::Error::msg(
            "Tinoleaf: password reset links need an APP_KEY of at least 32 characters; run `key:generate`",
        ));
    }
    Ok(key)
}

fn signature(panel_id: &str, token: &str, email: &str) -> laravel::Result<Hmac<Sha256>> {
    let key = app_key()?;
    let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes()).expect("HMAC takes any key length");
    mac.update(panel_id.as_bytes());
    mac.update(b"\n");
    mac.update(token.as_bytes());
    mac.update(b"\n");
    mac.update(login_rate_key(email).as_bytes());
    Ok(mac)
}

fn notice(locale: Locale, title: Text) -> ActionResult {
    ActionResult {
        notification: Notification {
            status: NotificationStatus::Success,
            title: title.get(locale).to_owned(),
            body: None,
        },
        redirect: None,
        fill_form: serde_json::Map::new(),
    }
}

/// One `@` with text on both sides, no whitespace or control characters, at most 254 characters.
pub(crate) fn plausible_email(email: &str) -> bool {
    let Some((local, domain)) = email.split_once('@') else {
        return false;
    };
    email.chars().count() <= 254
        && !local.is_empty()
        && !domain.is_empty()
        && !domain.contains('@')
        && !email.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// Percent-encodes everything but `A-Z a-z 0-9 - . _ ~`, as PHP's `rawurlencode`, so every edition writes
/// the same link.
fn encode_component(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
            out.push(char::from(byte));
        } else {
            let _ = write!(out, "%{byte:02X}");
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::{encode_component, plausible_email};

    #[test]
    fn emails_need_one_at_sign_with_text_around_it() {
        for good in ["a@b", "minh.anh+shop@example.com", "đạt@ví-dụ.vn"] {
            assert!(plausible_email(good), "{good}");
        }
        for bad in ["", "@", "a@", "@b", "a@b@c", "a b@c", "a@b\u{0}", "ab"] {
            assert!(!plausible_email(bad), "{bad:?}");
        }
        assert!(!plausible_email(&format!("{}@x.vn", "a".repeat(250))));
    }

    #[test]
    fn link_emails_are_encoded_as_rawurlencode_does() {
        assert_eq!(
            encode_component("minh.anh+shop@example.com"),
            "minh.anh%2Bshop%40example.com"
        );
        assert_eq!(encode_component("a b~_-"), "a%20b~_-");
        assert_eq!(encode_component("đ"), "%C4%91");
    }
}
