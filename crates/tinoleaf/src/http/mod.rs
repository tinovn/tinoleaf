//! The panel's routes, all in the app's `web` group (session, cookies, CSRF), under the panel's path.
//! `schema/v1/http-contract.md` is the contract they follow.

mod access;
pub(crate) mod actions;
mod auth;
pub(crate) mod headers;
mod infolist;
pub(crate) mod options;
pub(crate) mod records;
pub(crate) mod rows;
mod schema_page;
mod shell;
pub(crate) mod support;
pub(crate) mod trash;
mod widgets;

use laravel::auth::Authenticatable;
use laravel::container::Registrar;
use serde::Serialize;

use access::PanelAccess;
use headers::SecurityHeaders;

pub(crate) fn register<U: Authenticatable + Serialize>(app: &mut Registrar, path: String) {
    // In the `web` group (outermost there), for the errors of the session, CSRF and auth layers, and in
    // the global middleware, for what the router answers before any group runs (`405`).
    let headers_path = path.clone();
    app.middleware().prepend(SecurityHeaders { path: path.clone() });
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
                route.get("/_rows/{resource}", rows::show::<U>);
                route.post("/_records/{resource}", records::create::<U>);
                route.get("/_records/{resource}/{key}", records::show::<U>);
                route.get("/_infolist/{resource}/{key}", infolist::show::<U>);
                route.patch("/_records/{resource}/{key}", records::edit::<U>);
                route.delete("/_records/{resource}/{key}", records::delete::<U>);
                route.post("/_action/{resource}/{action}", actions::run::<U>);
                route.get("/_options/{resource}/{name}", options::show::<U>);
                route.get("/_widgets/{id}", widgets::show::<U>);
            });
            route.get("/", shell::show::<U>);
            route.get("/{*rest}", shell::show::<U>);
        });
    });
}
