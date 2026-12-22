//! "Forgot password?" on the login page: a one-time link by email that sets a new password
//! (`schema/v1/http-contract.md` §4). Off unless a panel sets [`Panel::password_reset`](crate::Panel::password_reset).

use std::future::Future;
use std::sync::Arc;

use laravel::auth::__private::DerivedAuthenticatable;
use laravel::auth::{Authenticatable, UserProvider};
use laravel::container::Registrar;
use laravel::hash::PasswordHash;
use laravel::model::{Model, Users};

use crate::profile::Profile;
use crate::resource::BoxFuture;

/// Minutes a reset link works when [`PasswordReset::ttl_minutes`] is not set.
const DEFAULT_TTL_MINUTES: u32 = 60;

/// Fewest characters of a new password when neither [`PasswordReset::min_password_length`] nor the panel's
/// [`Profile`] sets it: the profile's own default.
const DEFAULT_MIN_PASSWORD_LENGTH: u32 = 12;

/// Sends the reset link instead of Tinoleaf's plain email: the user and the absolute link.
type SendUsing<U> = Arc<dyn Fn(U, String) -> BoxFuture<'static, laravel::Result<()>> + Send + Sync>;

/// How a panel's "Forgot password?" works. Set with [`Panel::password_reset`](crate::Panel::password_reset):
///
/// ```ignore
/// Panel::make("admin").password_reset(PasswordReset::make().ttl_minutes(60).min_password_length(12))
/// ```
///
/// The link is built from `APP_URL` (or [`base_url`](Self::base_url)), never from the request's `Host`.
/// The default email is plain text in the panel's language, sent in the background through the app's default
/// mailer; [`send_using`](Self::send_using) replaces it.
pub struct PasswordReset<U> {
    pub(crate) ttl_minutes: u32,
    pub(crate) min_password_length: Option<u32>,
    pub(crate) base_url: Option<String>,
    pub(crate) send_using: Option<SendUsing<U>>,
}

impl<U> Clone for PasswordReset<U> {
    fn clone(&self) -> Self {
        Self {
            ttl_minutes: self.ttl_minutes,
            min_password_length: self.min_password_length,
            base_url: self.base_url.clone(),
            send_using: self.send_using.clone(),
        }
    }
}

impl<U> Default for PasswordReset<U> {
    fn default() -> Self {
        Self::make()
    }
}

impl<U> PasswordReset<U> {
    /// Links that work for 60 minutes; new passwords as long as the profile page asks (12 characters without
    /// a profile).
    #[must_use]
    pub fn make() -> Self {
        Self {
            ttl_minutes: DEFAULT_TTL_MINUTES,
            min_password_length: None,
            base_url: None,
            send_using: None,
        }
    }

    /// Minutes a link works, 15 to 120 (checked at boot). Default 60.
    #[must_use]
    pub fn ttl_minutes(mut self, minutes: u32) -> Self {
        self.ttl_minutes = minutes;
        self
    }

    /// Fewest characters of the new password, 8 to 128 and at least the profile page's
    /// [`password_min_length`](Profile::password_min_length) (checked at boot). Default: the profile's, or 12.
    #[must_use]
    pub fn min_password_length(mut self, length: u32) -> Self {
        self.min_password_length = Some(length);
        self
    }

    /// The origin the link starts with, such as `https://shop.example.com`, instead of `APP_URL`. Absolute
    /// `http(s)` without query or fragment (checked at boot).
    #[must_use]
    pub fn base_url(mut self, url: impl Into<String>) -> Self {
        self.base_url = Some(url.into());
        self
    }

    /// Sends the link yourself, such as through a queued notification. `send` gets the user and the absolute
    /// link; an error is logged, the token is dropped, and the answer stays the same `200`. Keep it quick
    /// (queue the work): a slow send makes an existing account answer later than an unknown one.
    #[must_use]
    pub fn send_using<F, Fut>(mut self, send: F) -> Self
    where
        F: Fn(U, String) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<()>> + Send + 'static,
    {
        self.send_using = Some(Arc::new(move |user, url| Box::pin(send(user, url))));
        self
    }

    /// The length the reset form asks for: this setting, else the profile's, else 12.
    pub(crate) fn min_length(&self, profile: Option<&Profile>) -> u32 {
        self.min_password_length
            .or_else(|| profile.map(|profile| profile.password_min_length))
            .unwrap_or(DEFAULT_MIN_PASSWORD_LENGTH)
    }
}

/// Finds and updates users as the framework's `model::Users` does: by the username column (`email`), the
/// password column, and the remember token column.
pub(crate) struct ResetUsers<U> {
    /// Adds the provider to the container, once per user type.
    pub(crate) register: fn(&mut Registrar),
    pub(crate) find_for_login: fn(String) -> BoxFuture<'static, laravel::Result<Option<U>>>,
    pub(crate) update_password: fn(U, PasswordHash) -> BoxFuture<'static, laravel::Result<()>>,
    pub(crate) update_remember_token: fn(U, String) -> BoxFuture<'static, laravel::Result<()>>,
}

impl<U> Clone for ResetUsers<U> {
    fn clone(&self) -> Self {
        *self
    }
}

impl<U> Copy for ResetUsers<U> {}

/// The `model::Users` provider in the container, under a type of Tinoleaf's own so that it never clashes with
/// the app's services.
struct Provider<U>(Arc<Users<U>>);

impl<U> ResetUsers<U>
where
    U: Model + Authenticatable<Id = <U as Model>::Key> + DerivedAuthenticatable,
{
    pub(crate) fn new() -> Self {
        Self {
            register: |app| {
                app.singleton(|container| async move {
                    Ok(Provider::<U>(<Users<U> as UserProvider>::__resolve(container).await?))
                });
            },
            find_for_login: |login| Box::pin(async move { provider::<U>().await?.0.find_for_login(&login).await }),
            update_password: |user, hash| {
                Box::pin(async move { provider::<U>().await?.0.update_password(&user, &hash).await })
            },
            update_remember_token: |user, token| {
                Box::pin(async move { provider::<U>().await?.0.update_remember_token(&user, &token).await })
            },
        }
    }
}

async fn provider<U>() -> laravel::Result<laravel::container::Inject<Provider<U>>>
where
    U: Model + Authenticatable<Id = <U as Model>::Key> + DerivedAuthenticatable,
{
    laravel::resolve::<Provider<U>>().await
}

/// A panel's setting with the user lookups it needs.
pub(crate) struct PasswordResetSetup<U> {
    pub(crate) config: PasswordReset<U>,
    pub(crate) users: ResetUsers<U>,
}

impl<U> Clone for PasswordResetSetup<U> {
    fn clone(&self) -> Self {
        Self {
            config: self.config.clone(),
            users: self.users,
        }
    }
}

/// `https://shop.example.com` or `http://127.0.0.1:8000/sub`: absolute `http(s)`, a host, no query or
/// fragment, no whitespace or `\`.
pub(crate) fn valid_base_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://")) else {
        return false;
    };
    let host = rest.split('/').next().unwrap_or_default();
    !host.is_empty()
        && !host.contains('@')
        && !url.contains(['?', '#', '\\'])
        && !url.chars().any(|c| c.is_whitespace() || c.is_control())
}

#[cfg(test)]
mod tests {
    use super::{PasswordReset, valid_base_url};
    use crate::profile::Profile;

    #[test]
    fn the_reset_form_asks_at_least_what_the_profile_asks() {
        let reset = PasswordReset::<()>::make();
        assert_eq!(reset.min_length(None), 12);
        assert_eq!(reset.min_length(Some(&Profile::new().password_min_length(16))), 16);
        assert_eq!(
            PasswordReset::<()>::make()
                .min_password_length(10)
                .min_length(Some(&Profile::new())),
            10
        );
    }

    #[test]
    fn base_urls_are_absolute_http_without_query() {
        for good in ["https://shop.example.com", "http://127.0.0.1:8000", "https://x.vn/sub"] {
            assert!(valid_base_url(good), "{good}");
        }
        for bad in [
            "shop.example.com",
            "//shop.example.com",
            "ftp://x.vn",
            "https://",
            "https://x.vn?a=1",
            "https://x.vn#top",
            "https://user@x.vn",
            "https://x .vn",
            "javascript:alert(1)",
        ] {
            assert!(!valid_base_url(bad), "{bad}");
        }
    }
}
