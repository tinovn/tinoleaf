use std::marker::PhantomData;

use laravel::auth::Authenticatable;
use laravel::http::{Middleware, Next, Request, Response};

use crate::i18n::Text;
use crate::panel::Panel;

/// Lets a request through only for a signed-in user that passes the panel's `access(..)` and
/// `login_guard(..)`: `401` for a guest, `403` otherwise. `login_guard` is checked on every request too,
/// so locking an account shuts out its open sessions and remember cookies. A struct, because `#[middleware]` takes no generic parameter (spike S2).
pub(crate) struct PanelAccess<U>(PhantomData<fn() -> U>);

impl<U> PanelAccess<U> {
    pub(crate) fn new() -> Self {
        Self(PhantomData)
    }
}

impl<U: Authenticatable> Middleware for PanelAccess<U> {
    async fn handle(&self, request: Request, next: Next) -> laravel::Result<Response> {
        let Some(user) = request.user::<U>().await? else {
            return Err(laravel::abort_with(401, "Unauthenticated."));
        };
        let panel = laravel::resolve::<Panel<U>>().await?;
        if !(panel.allows(&user) && panel.passes_login_guard(&user)) {
            return Err(laravel::abort_with(403, Text::NoPanelAccess.get(panel.locale)));
        }
        Ok(next.run(request).await)
    }
}
