//! `{path}/_profile/*`, for a panel with a [`Profile`](crate::Profile): change password, two-step sign-in,
//! signed-in sessions. Each request that weakens or resets the account's security asks for the current
//! password again, counted per user (`schema/v1/http-contract.md` §4).

use std::sync::Arc;

use hmac::{Hmac, KeyInit, Mac};
use laravel::auth::{Auth, Authenticatable};
use laravel::db::{self, col};
use laravel::hash::{MAX_PASSWORD_BYTES, Password};
use laravel::http::{Json, Request, StatusCode};
use laravel::rate_limit::{self, Limit};
use laravel::time::{Timestamp, ToSpan};
use laravel::validation::invalid;
use serde::Serialize;
use serde_json::Value;
use sha2::Sha256;

use super::auth::auth_id_text;
use super::support::not_found;
use crate::i18n::Text;
use crate::panel::Panel;
use crate::profile::Profile;
use crate::schema::{
    Locale, ProfileCapabilities, RecoveryCodesResponse, SessionItem, SessionsResponse, TwoFactorSetupResponse,
};
use crate::two_factor::{self, TwoFactor};

/// Body of the requests that ask for the current password again.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct CurrentPasswordInput {
    pub current_password: Option<Password>,
}

/// Body of `POST {path}/_profile/password`.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct PasswordChangeInput {
    pub current_password: Option<Password>,
    pub password: Option<Password>,
    pub password_confirmation: Option<Password>,
}

/// Body of `POST {path}/_profile/2fa/confirm`.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct TwoFactorConfirmInput {
    pub code: Option<String>,
}

/// Current-password checks of one user: someone at an unlocked screen cannot guess it.
fn current_password_limit() -> Limit {
    Limit::per(5, 15.minutes())
}

/// Codes tried for one user while turning two-step sign-in on.
fn confirm_limit() -> Limit {
    Limit::per(5, 5.minutes())
}

/// The signed-in user and the panel's profile settings; `404` when the panel has no profile page.
async fn context<'a, U: Authenticatable>(auth: &Auth<U>, panel: &'a Panel<U>) -> laravel::Result<(U, &'a Profile)> {
    let profile = panel.profile.as_ref().ok_or_else(not_found)?;
    let user = auth
        .user()
        .await?
        .ok_or_else(|| laravel::abort_with(401, "Unauthenticated."))?;
    Ok((user, profile))
}

/// Refuses with `422` unless `password` is the user's current password; `429` past five wrong tries.
async fn check_current_password<U: Authenticatable>(
    auth: &Auth<U>,
    panel: &Panel<U>,
    user_id: &str,
    password: Option<Password>,
) -> laravel::Result<Password> {
    let locale = panel.locale;
    let Some(password) = password.filter(|password| !password.as_ref().is_empty()) else {
        invalid!(current_password => Text::CurrentPasswordRequired.get(locale));
    };
    let counter = format!("tinoleaf:{}:profile:password:{user_id}", panel.id);
    rate_limit::attempt(&counter, current_password_limit()).await??;
    if !auth.check_password(&password).await? {
        invalid!(current_password => Text::CurrentPasswordWrong.get(locale));
    }
    rate_limit::clear(&counter).await?;
    Ok(password)
}

/// What the profile page offers this user, for `_schema?page=profile`.
pub(crate) async fn capabilities<U: Authenticatable>(
    panel: &Panel<U>,
    user: &U,
) -> laravel::Result<ProfileCapabilities> {
    let profile = panel.profile.as_ref().ok_or_else(not_found)?;
    let two_factor = profile.two_factor_issuer.is_some();
    let row = match two_factor {
        true => TwoFactor::enabled(&auth_id_text(user)?).await?,
        false => None,
    };
    Ok(ProfileCapabilities {
        change_password: true,
        password_min_length: profile.password_min_length,
        two_factor,
        two_factor_enabled: row.is_some(),
        recovery_codes_left: row.as_ref().map(TwoFactor::recovery_codes_left).transpose()?,
        sessions: sessions_listed(profile),
    })
}

/// Sessions are listed only when the panel asks and the app keeps them in its database.
fn sessions_listed(profile: &Profile) -> bool {
    profile.sessions
        && matches!(
            laravel::config().session.driver,
            laravel::config::session::Driver::Database
        )
}

/// `POST _profile/password`: a new password after the current one. The framework then gives this
/// session a new id and ends the user's other sessions and remember cookies.
pub(crate) async fn change_password<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<StatusCode> {
    let (user, profile) = context(&auth, &panel).await?;
    let locale = panel.locale;
    let input: PasswordChangeInput = request.validate().await?;
    let new = input.password.filter(|password| !password.as_ref().is_empty());
    let Some(new) = new else {
        invalid!(password => Text::NewPasswordRequired.get(locale));
    };
    let length = u32::try_from(new.as_ref().chars().count()).unwrap_or(u32::MAX);
    if length < profile.password_min_length {
        invalid!(password => Text::NewPasswordTooShort.get(locale).replace(":min", &profile.password_min_length.to_string()));
    }
    if new.as_ref().len() > MAX_PASSWORD_BYTES {
        invalid!(password => Text::NewPasswordTooLong.get(locale));
    }
    if input.password_confirmation.as_ref().map(AsRef::as_ref) != Some(new.as_ref()) {
        invalid!(password_confirmation => Text::PasswordConfirmationMismatch.get(locale));
    }
    check_current_password(&auth, &panel, &auth_id_text(&user)?, input.current_password).await?;
    auth.update_password(&new).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// `POST _profile/2fa/setup`: a new secret, not on until a first code confirms it. Replaces a secret that
/// was never confirmed; `422` while two-step sign-in is on.
pub(crate) async fn two_factor_setup<U: Authenticatable + Serialize>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<Json<TwoFactorSetupResponse>> {
    let (user, profile) = context(&auth, &panel).await?;
    let issuer = profile.two_factor_issuer.clone().ok_or_else(not_found)?;
    let input: CurrentPasswordInput = request.validate().await?;
    let user_id = auth_id_text(&user)?;
    if TwoFactor::enabled(&user_id).await?.is_some() {
        invalid!(code => Text::TwoFactorAlreadyOn.get(panel.locale));
    }
    check_current_password(&auth, &panel, &user_id, input.current_password).await?;
    let secret = TwoFactor::start(&user_id, panel.totp_cipher.as_deref()).await?;
    let account = super::auth::describe(&user)?.email;
    Ok(Json(TwoFactorSetupResponse {
        qr_svg_data_url: two_factor::qr_svg_data_url(&two_factor::otpauth_uri(&issuer, &account, &secret))?,
        secret: two_factor::grouped(&secret),
    }))
}

/// `POST _profile/2fa/confirm`: the first code from the app turns two-step sign-in on and gives the
/// recovery codes, shown once.
pub(crate) async fn two_factor_confirm<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<Json<RecoveryCodesResponse>> {
    let (user, profile) = context(&auth, &panel).await?;
    profile.two_factor_issuer.as_ref().ok_or_else(not_found)?;
    let locale = panel.locale;
    let input: TwoFactorConfirmInput = request.validate().await?;
    let code = input.code.as_deref().map(str::trim).unwrap_or_default();
    if code.is_empty() {
        invalid!(code => Text::TwoFactorCodeRequired.get(locale));
    }
    let user_id = auth_id_text(&user)?;
    let Some(row) = TwoFactor::of(&user_id).await?.filter(|row| row.confirmed_at.is_none()) else {
        invalid!(code => Text::TwoFactorSetupMissing.get(locale));
    };
    let counter = format!("tinoleaf:{}:2fa:confirm:{user_id}", panel.id);
    rate_limit::attempt(&counter, confirm_limit()).await??;
    let accepted = match row.matching_step(panel.totp_cipher.as_deref(), code).await? {
        Some(step) => row.use_step(step).await?,
        None => false,
    };
    if !accepted {
        invalid!(code => Text::TwoFactorCodeWrong.get(locale));
    }
    rate_limit::clear(&counter).await?;
    Ok(Json(RecoveryCodesResponse {
        recovery_codes: row.new_recovery_codes().await?,
    }))
}

/// `POST _profile/2fa/recovery-codes`: eight new recovery codes; the old ones stop working.
pub(crate) async fn recovery_codes<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<Json<RecoveryCodesResponse>> {
    let (user, profile) = context(&auth, &panel).await?;
    profile.two_factor_issuer.as_ref().ok_or_else(not_found)?;
    let input: CurrentPasswordInput = request.validate().await?;
    let user_id = auth_id_text(&user)?;
    let Some(row) = TwoFactor::enabled(&user_id).await? else {
        invalid!(code => Text::TwoFactorOff.get(panel.locale));
    };
    check_current_password(&auth, &panel, &user_id, input.current_password).await?;
    Ok(Json(RecoveryCodesResponse {
        recovery_codes: row.new_recovery_codes().await?,
    }))
}

/// `DELETE _profile/2fa`: turns two-step sign-in off.
pub(crate) async fn two_factor_disable<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<StatusCode> {
    let (user, profile) = context(&auth, &panel).await?;
    profile.two_factor_issuer.as_ref().ok_or_else(not_found)?;
    let input: CurrentPasswordInput = request.validate().await?;
    let user_id = auth_id_text(&user)?;
    check_current_password(&auth, &panel, &user_id, input.current_password).await?;
    TwoFactor::remove(&user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(db::FromRow)]
struct SessionRow {
    id: String,
    ip_address: Option<String>,
    user_agent: Option<String>,
    last_activity: Timestamp,
}

/// `GET _profile/sessions`: the user's live sessions, newest first, at most 100.
pub(crate) async fn sessions<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<Json<SessionsResponse>> {
    let (user, profile) = context(&auth, &panel).await?;
    if !sessions_listed(profile) {
        return Err(not_found());
    }
    let config = laravel::config();
    let settings = &config.session;
    let table = match &settings.connection {
        Some(name) => db::connection(name)?.table(settings.table.as_str()),
        None => db::table(settings.table.as_str()),
    };
    let idle_since = Timestamp::now()
        .checked_sub(*settings.lifetime)
        .unwrap_or(Timestamp::MIN);
    let rows: Vec<SessionRow> = table
        .select(["id", "ip_address", "user_agent", "last_activity"])
        .filter(user_condition(serde_json::to_value(user.auth_id())?))
        .filter(col("last_activity").ge(idle_since))
        .order_by(col("last_activity").desc())
        .limit(100)
        .get()
        .await?;
    let current = request.session()?.id();
    let key = config.app.key.clone().unwrap_or_default();
    Ok(Json(SessionsResponse {
        sessions: rows
            .into_iter()
            .map(|row| SessionItem {
                id: session_digest(&key, &row.id),
                device: device(row.user_agent.as_deref().unwrap_or_default(), panel.locale),
                ip: row.ip_address,
                last_active_at: row.last_activity.to_string(),
                current: row.id == current,
            })
            .collect(),
    }))
}

/// `POST _profile/sessions/revoke-others`: ends every other session and remember cookie of the user,
/// as Laravel's `logoutOtherDevices` does: the password is stored again with a new hash.
pub(crate) async fn revoke_other_sessions<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<StatusCode> {
    let (user, profile) = context(&auth, &panel).await?;
    if !profile.sessions {
        return Err(not_found());
    }
    let input: CurrentPasswordInput = request.validate().await?;
    let password = check_current_password(&auth, &panel, &auth_id_text(&user)?, input.current_password).await?;
    auth.update_password(&password).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Deletes every stored session of the user when sessions live in the database; with other drivers the new
/// password hash alone ends them, since the framework signs each session with it.
pub(crate) async fn delete_stored_sessions(user_id: Value) -> laravel::Result<()> {
    let config = laravel::config();
    let settings = &config.session;
    if !matches!(settings.driver, laravel::config::session::Driver::Database) {
        return Ok(());
    }
    let table = match &settings.connection {
        Some(name) => db::connection(name)?.table(settings.table.as_str()),
        None => db::table(settings.table.as_str()),
    };
    table.filter(user_condition(user_id)).delete().await?;
    Ok(())
}

/// The sessions table's `user_id` as the framework writes it: an integer, a UUID, or text.
fn user_condition(user_id: Value) -> db::Condition {
    match user_id {
        Value::Number(id) if id.is_i64() => col("user_id").eq(id.as_i64().unwrap_or_default()),
        Value::Number(id) => col("user_id").eq(id.as_u64().unwrap_or_default()),
        Value::String(id) => match laravel::str::Uuid::parse_str(&id) {
            Ok(uuid) => col("user_id").eq(uuid),
            Err(_) => col("user_id").eq(id),
        },
        other => col("user_id").eq(other.to_string()),
    }
}

/// What the browser sees instead of a session id: HMAC-SHA256 with the app key, 32 hex characters.
fn session_digest(key: &str, session_id: &str) -> String {
    let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes()).expect("HMAC takes any key length");
    mac.update(b"tinoleaf-session:");
    mac.update(session_id.as_bytes());
    mac.finalize().into_bytes()[..16]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// "Chrome trên macOS" from a user agent: the browser and the system, or a plain word when unknown.
pub(crate) fn device(user_agent: &str, locale: Locale) -> String {
    let browser = [
        ("Edg/", "Edge"),
        ("OPR/", "Opera"),
        ("Firefox/", "Firefox"),
        ("Chrome/", "Chrome"),
        ("Safari/", "Safari"),
    ]
    .iter()
    .find(|(token, _)| user_agent.contains(token))
    .map(|(_, name)| *name);
    let system = [
        ("iPhone", "iOS"),
        ("iPad", "iPadOS"),
        ("Android", "Android"),
        ("Windows", "Windows"),
        ("Mac OS X", "macOS"),
        ("Linux", "Linux"),
    ]
    .iter()
    .find(|(token, _)| user_agent.contains(token))
    .map(|(_, name)| *name);
    let unknown = Text::UnknownBrowser.get(locale);
    match (browser, system) {
        (Some(browser), Some(system)) => format!("{browser} {} {system}", Text::On.get(locale)),
        (Some(browser), None) => browser.to_owned(),
        (None, Some(system)) => format!("{unknown} {} {system}", Text::On.get(locale)),
        (None, None) => unknown.to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn devices_read_from_common_user_agents() {
        let mac_chrome = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
        assert_eq!(device(mac_chrome, Locale::Vi), "Chrome trên macOS");
        assert_eq!(device(mac_chrome, Locale::En), "Chrome on macOS");
        let iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
        assert_eq!(device(iphone, Locale::Vi), "Safari trên iOS");
        let edge = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0";
        assert_eq!(device(edge, Locale::Vi), "Edge trên Windows");
        assert_eq!(device("", Locale::Vi), "Trình duyệt không rõ");
        assert_eq!(device("curl/8.0", Locale::En), "Unknown browser");
    }

    #[test]
    fn a_session_digest_is_32_hex_characters_and_hides_the_id() {
        let digest = session_digest("base64:key", "abc123");
        assert_eq!(digest.len(), 32);
        assert!(digest.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()));
        assert_ne!(digest, session_digest("base64:other", "abc123"));
        assert!(!digest.contains("abc123"));
    }
}
