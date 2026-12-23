//! Sign-in checked by the app instead of the stored password: another service, a directory, a legacy system.

use std::fmt;
use std::future::Future;
use std::ops::Deref;
use std::sync::{Mutex, PoisonError};

use laravel::cookie::{Cookie, Removal};
use laravel::hash::Password;
use laravel::http::{Request, Response};
use serde_json::Value;

use crate::resource::BoxFuture;

/// Checks the sign-ins of a panel, added with [`Panel::sign_in`](crate::Panel::sign_in):
///
/// ```ignore
/// struct Directory;
///
/// impl SignInProvider<User> for Directory {
///     async fn password(
///         &self,
///         email: &str,
///         password: &Password,
///         request: &SignInRequest,
///     ) -> laravel::Result<SignIn<User>> {
///         match directory::check(email, password.as_str()).await? {
///             Answer::Token(token) => {
///                 request.session()?.put("directory.token", &token);
///                 Ok(SignIn::User(User::from_directory(email).await?))
///             }
///             Answer::NeedsCode(ticket) => Ok(SignIn::TwoFactor(json!({ "ticket": ticket }))),
///             Answer::Wrong => Ok(SignIn::Refused(None)),
///         }
///     }
/// }
/// ```
///
/// Tinoleaf keeps what must not be forgotten: it counts the attempts before it calls the provider, gives the
/// session a new id, and checks `access` and `login_guard` whatever the provider answers. "Remember me" is not
/// offered, and ignored when sent: its cookie would sign the user in again without asking the provider.
///
/// What the provider writes to `request.session()` is still there under the new session id. When the sign-in
/// is refused, by the provider, by the panel or by an error, those writes are undone.
///
/// An `Err` answers `500` and is logged with its message, so never put a password, a code or `pending` in one.
/// Give calls to other services a short timeout: the visitor waits for them, at sign-out too.
pub trait SignInProvider<U>: Send + Sync + 'static {
    /// Checks `email` (trimmed, otherwise as typed) and `password`.
    fn password(
        &self,
        email: &str,
        password: &Password,
        request: &SignInRequest,
    ) -> impl Future<Output = laravel::Result<SignIn<U>>> + Send;

    /// Checks the `code` typed after [`SignIn::TwoFactor`], with the `pending` it carried. `code` is trimmed and
    /// not empty, but may be anything the visitor typed. Refuses every code unless overridden.
    fn two_factor(
        &self,
        pending: Value,
        code: &str,
        request: &SignInRequest,
    ) -> impl Future<Output = laravel::Result<SignIn<U>>> + Send {
        let _ = (pending, code, request);
        async { Ok(SignIn::Refused(None)) }
    }

    /// Called at sign-out while the session still holds its data, to end the user's session elsewhere. An error
    /// is logged and the user is signed out all the same. Does nothing unless overridden.
    fn signed_out(&self, user: &U, request: &SignInRequest) -> impl Future<Output = laravel::Result<()>> + Send {
        let _ = (user, request);
        async { Ok(()) }
    }
}

/// What a [`SignInProvider`] answers.
pub enum SignIn<U> {
    /// Signs this user in, if the panel's `access` and `login_guard` let them.
    User(U),
    /// Asks for a code. The value comes back to [`SignInProvider::two_factor`]; it waits in the session, on the
    /// server, for five minutes from the password step, and a new one from `two_factor` does not extend that.
    TwoFactor(Value),
    /// Signs no one in. The text is shown as is, under the email or the code; `None` shows the panel's usual
    /// message. A text that tells an unknown account from a wrong password helps an attacker find accounts.
    Refused(Option<String>),
}

/// Leaves out the user, `pending` and the text: a sign-in must not end up in a log.
impl<U> fmt::Debug for SignIn<U> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::User(_) => "User(..)",
            Self::TwoFactor(_) => "TwoFactor(..)",
            Self::Refused(_) => "Refused(..)",
        })
    }
}

/// The request a [`SignInProvider`] answers: everything the framework's [`Request`] reads (`session()`, `ip()`,
/// `cookie(..)`), and cookies to send back.
pub struct SignInRequest {
    request: Request,
    cookies: Mutex<Vec<Cookie>>,
}

impl SignInRequest {
    pub(crate) fn new(request: Request) -> Self {
        Self {
            request,
            cookies: Mutex::new(Vec::new()),
        }
    }

    /// Sends a cookie with the answer when the visitor is signed in, asked for a code, or signed out. A refused
    /// sign-in sends none. It is encrypted like every cookie of the app, unless the app excepts its name with
    /// `EncryptCookies::except`.
    pub fn with_cookie(&self, cookie: impl Into<Cookie>) {
        self.cookies
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(cookie.into());
    }

    /// Removes a cookie from the browser, under the same rule as [`with_cookie`](Self::with_cookie).
    pub fn without_cookie(&self, cookie: impl Into<Removal>) {
        self.with_cookie(cookie.into());
    }

    /// `response` with the provider's cookies.
    pub(crate) fn send_cookies(&self, response: Response) -> Response {
        std::mem::take(&mut *self.cookies.lock().unwrap_or_else(PoisonError::into_inner))
            .into_iter()
            .fold(response, Response::with_cookie)
    }
}

impl Deref for SignInRequest {
    type Target = Request;

    fn deref(&self) -> &Request {
        &self.request
    }
}

/// Without the request: its input holds the password or the code.
impl fmt::Debug for SignInRequest {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("SignInRequest").finish_non_exhaustive()
    }
}

/// [`SignInProvider`] behind a pointer, as the panel keeps it.
pub(crate) trait ErasedSignInProvider<U>: Send + Sync {
    fn password<'a>(
        &'a self,
        email: &'a str,
        password: &'a Password,
        request: &'a SignInRequest,
    ) -> BoxFuture<'a, laravel::Result<SignIn<U>>>;

    fn two_factor<'a>(
        &'a self,
        pending: Value,
        code: &'a str,
        request: &'a SignInRequest,
    ) -> BoxFuture<'a, laravel::Result<SignIn<U>>>;

    fn signed_out<'a>(&'a self, user: &'a U, request: &'a SignInRequest) -> BoxFuture<'a, laravel::Result<()>>;
}

impl<U: 'static, P: SignInProvider<U>> ErasedSignInProvider<U> for P {
    fn password<'a>(
        &'a self,
        email: &'a str,
        password: &'a Password,
        request: &'a SignInRequest,
    ) -> BoxFuture<'a, laravel::Result<SignIn<U>>> {
        Box::pin(SignInProvider::password(self, email, password, request))
    }

    fn two_factor<'a>(
        &'a self,
        pending: Value,
        code: &'a str,
        request: &'a SignInRequest,
    ) -> BoxFuture<'a, laravel::Result<SignIn<U>>> {
        Box::pin(SignInProvider::two_factor(self, pending, code, request))
    }

    fn signed_out<'a>(&'a self, user: &'a U, request: &'a SignInRequest) -> BoxFuture<'a, laravel::Result<()>> {
        Box::pin(SignInProvider::signed_out(self, user, request))
    }
}
