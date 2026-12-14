//! The panel's routes, all in the app's `web` group (session, cookies, CSRF), under the panel's path.
//! `schema/v1/http-contract.md` is the contract they follow.

mod access;
mod auth;
pub(crate) mod headers;
mod schema_page;
mod shell;

use laravel::auth::Authenticatable;
use laravel::container::Registrar;
use serde::Serialize;

use access::PanelAccess;
use headers::SecurityHeaders;

pub(crate) fn register<U: Authenticatable + Serialize>(app: &mut Registrar, path: String) {
    let headers_path = path.clone();
    app.middleware().web(move |web| {
        web.prepend(SecurityHeaders { path: headers_path });
    });
    app.routing().web(move |route| {
        route.prefix(&path).group(|route| {
            route.post("/_login", auth::login::<U>);
            route.post("/_logout", auth::logout::<U>);
            route.middleware(PanelAccess::<U>::new()).group(|route| {
                route.get("/_me", auth::me::<U>);
                route.get("/_schema", schema_page::show::<U>);
            });
            route.get("/", shell::show::<U>);
            route.get("/{*rest}", shell::show::<U>);
        });
    });
}
