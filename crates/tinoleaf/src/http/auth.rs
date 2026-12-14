//! `_login`, `_logout` and `_me`. The order of `_login` is part of the contract
//! (`schema/v1/http-contract.md` §4): count attempts by account and by IP, check the password without
//! keeping a session, check `access` and `login_guard`, and only then keep the session. Every refusal
//! gives the same `422`, so the answer does not tell whether an account exists or may use the panel.

use laravel::auth::{Auth, Authenticatable};
use laravel::container::Inject;
use laravel::hash::Password;
use laravel::http::{Json, Request, StatusCode};
use laravel::rate_limit::{self, Limit};
use laravel::time::ToSpan;
use laravel::validation::invalid;
use serde::Serialize;
use serde_json::Value;

use crate::i18n::Text;
use crate::panel::Panel;
use crate::schema::Me;

/// Body of `POST {path}/_login`. Every field is optional here so that a missing one gets Tinoleaf's
/// message in the panel's language instead of the framework's English one.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct LoginInput {
    pub email: Option<String>,
    pub password: Option<Password>,
    pub remember: Option<bool>,
}

/// Failed logins of one account, and of one IP address over every account.
fn account_limit() -> Limit {
    Limit::per(5, 15.minutes())
}

fn ip_limit() -> Limit {
    Limit::per(20, 15.minutes())
}

pub(crate) async fn login<U: Authenticatable>(
    auth: Auth<U>,
    panel: Inject<Panel<U>>,
    request: Request,
) -> laravel::Result<StatusCode> {
    let locale = panel.locale;
    let input: LoginInput = request.validate().await?;
    let email = input.email.as_deref().map(normalize_email).unwrap_or_default();
    let Some(password) = input.password.filter(|password| !password.as_ref().is_empty()) else {
        if email.is_empty() {
            invalid!(email => Text::EmailRequired.get(locale), password => Text::PasswordRequired.get(locale));
        }
        invalid!(password => Text::PasswordRequired.get(locale));
    };
    if email.is_empty() {
        invalid!(email => Text::EmailRequired.get(locale));
    }
    let by_account = format!("tinoleaf:{}:login:account:{email}", panel.id);
    let by_ip = format!("tinoleaf:{}:login:ip:{}", panel.id, request.ip());
    rate_limit::check(&by_account, account_limit()).await??;
    rate_limit::check(&by_ip, ip_limit()).await??;

    let user = auth.validate(&email, &password).await?;
    let Some(user) = user.filter(|user| panel.allows(user) && panel.passes_login_guard(user)) else {
        rate_limit::hit(&by_account, account_limit()).await?;
        rate_limit::hit(&by_ip, ip_limit()).await?;
        invalid!(email => Text::LoginFailed.get(locale));
    };
    rate_limit::clear(&by_account).await?;
    // A new session id (no fixation); the remember cookie only when asked for.
    auth.login(&user).remember(input.remember.unwrap_or(false)).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Trims and lowercases, so `" Admin@Example.com"` counts and signs in as `admin@example.com`.
fn normalize_email(email: &str) -> String {
    email.trim().to_lowercase()
}

/// Signs out, clears the session and gives it a new id and CSRF token. Open to guests: it changes
/// nothing they could use.
pub(crate) async fn logout<U: Authenticatable>(auth: Auth<U>) -> laravel::Result<StatusCode> {
    auth.logout().await?;
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn me<U: Authenticatable + Serialize>(auth: Auth<U>) -> laravel::Result<Json<Me>> {
    let user = auth
        .user()
        .await?
        .ok_or_else(|| laravel::abort_with(401, "Unauthenticated."))?;
    Ok(Json(describe(&user)?))
}

/// `id` is the auth id as text; `email` the login field; `name` the `name` field, else the email.
pub(crate) fn describe<U: Authenticatable + Serialize>(user: &U) -> laravel::Result<Me> {
    let id = match serde_json::to_value(user.auth_id())? {
        Value::String(id) => id,
        other => other.to_string(),
    };
    let fields = serde_json::to_value(user)?;
    let text = |name: &str| fields.get(name).and_then(Value::as_str).map(str::to_owned);
    let email = text(U::LOGIN_FIELD).unwrap_or_default();
    let name = text("name").unwrap_or_else(|| email.clone());
    Ok(Me { id, name, email })
}

#[cfg(test)]
mod tests {
    use super::normalize_email;

    #[test]
    fn emails_are_trimmed_and_lowercased() {
        assert_eq!(normalize_email("  Minh.Anh@Example.COM "), "minh.anh@example.com");
    }
}
