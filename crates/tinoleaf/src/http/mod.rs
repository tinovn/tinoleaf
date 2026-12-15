//! The panel's routes, all in the app's `web` group (session, cookies, CSRF), under the panel's path.
//! `schema/v1/http-contract.md` is the contract they follow.

mod access;
pub(crate) mod actions;
mod auth;
pub(crate) mod csv;
pub(crate) mod headers;
mod infolist;
pub(crate) mod options;
pub(crate) mod records;
pub(crate) mod relations;
pub(crate) mod rows;
mod schema_page;
pub(crate) mod search;
mod shell;
pub(crate) mod support;
pub(crate) mod trash;
mod widgets;

use laravel::auth::{Auth, Authenticatable};
use laravel::container::{Inject, Registrar};
use laravel::http::Request;
use laravel::routing::Params;
use serde::Serialize;

use crate::panel::Panel;
use crate::validation_text::translate_error;
use access::PanelAccess;
use headers::SecurityHeaders;

fn translate_result<U: Send + Sync + 'static, T>(
    panel: &Panel<U>,
    resource: Option<&str>,
    action: Option<&str>,
    result: laravel::Result<T>,
) -> laravel::Result<T> {
    result.map_err(|error| translate_error(panel, resource, action, error))
}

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
                // Every panel data route translates framework `422` messages via `translate_result`.
                route.get(
                    "/_schema",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, request: Request| async move {
                        let result = schema_page::show(auth, panel.clone(), request).await;
                        translate_result(&panel, None, None, result)
                    },
                );
                route.get(
                    "/_rows/{resource}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<String>, request: Request| async move {
                        let slug = params.0.clone();
                        let result = rows::show(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    },
                );
                route.post(
                    "/_records/{resource}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<String>, request: Request| async move {
                        let slug = params.0.clone();
                        let result = records::create(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    },
                );
                route.get(
                    "/_records/{resource}/{key}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<(String, String)>| async move {
                        let slug = params.0.0.clone();
                        let result = records::show(auth, panel.clone(), params).await;
                        translate_result(&panel, Some(&slug), None, result)
                    },
                );
                route.get(
                    "/_infolist/{resource}/{key}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<(String, String)>| async move {
                        let slug = params.0.0.clone();
                        let result = infolist::show(auth, panel.clone(), params).await;
                        translate_result(&panel, Some(&slug), None, result)
                    },
                );
                route.patch(
                    "/_records/{resource}/{key}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<(String, String)>, request: Request| async move {
                        let slug = params.0.0.clone();
                        let result = records::edit(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    },
                );
                route.delete(
                    "/_records/{resource}/{key}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<(String, String)>| async move {
                        let slug = params.0.0.clone();
                        let result = records::delete(auth, panel.clone(), params).await;
                        translate_result(&panel, Some(&slug), None, result)
                    },
                );
                route.post(
                    "/_action/{resource}/{action}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<(String, String)>, request: Request| async move {
                        let (slug, action) = params.0.clone();
                        let result = actions::run(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), Some(&action), result)
                    },
                );
                route.get(
                    "/_options/{resource}/{name}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<(String, String)>, request: Request| async move {
                        let slug = params.0.0.clone();
                        let result = options::show(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    },
                );
                route.get(
                    "/_widgets/{id}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<String>, request: Request| async move {
                        let result = widgets::show(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    },
                );
                // Its only `422` is Tinoleaf's own message for a long `q`: nothing to translate.
                route.get("/_search", search::show::<U>);
                // On a child's route the child's key is `{key}`, as on its own `_records` route, so that
                // `unique(.., ignore = route("key"))` in the child's input leaves the child itself out. A
                // child's form errors carry the child resource's labels only through its own pages; here
                // the framework's messages are translated without field labels.
                route.get(
                    "/_relations/{resource}/{parent}/{relation}/_rows",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<(String, String, String)>, request: Request| async move {
                        let result = relations::rows(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    },
                );
                route.post(
                    "/_relations/{resource}/{parent}/{relation}/_records",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<(String, String, String)>, request: Request| async move {
                        let result = relations::create(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    },
                );
                route.patch(
                    "/_relations/{resource}/{parent}/{relation}/_records/{key}",
                    |auth: Auth<U>,
                     panel: Inject<Panel<U>>,
                     params: Params<(String, String, String, String)>,
                     request: Request| async move {
                        let result = relations::update(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    },
                );
                route.delete(
                    "/_relations/{resource}/{parent}/{relation}/_records/{key}",
                    relations::delete::<U>,
                );
                route.get(
                    "/_relations/{resource}/{parent}/{relation}/_attach-options",
                    relations::attach_options::<U>,
                );
                route.post(
                    "/_relations/{resource}/{parent}/{relation}/_attach",
                    relations::attach::<U>,
                );
                route.post(
                    "/_relations/{resource}/{parent}/{relation}/_detach",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<(String, String, String)>, request: Request| async move {
                        let result = relations::detach(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    },
                );
                route.get(
                    "/_export/{resource}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<String>, request: Request| async move {
                        let slug = params.0.clone();
                        let result = csv::export(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    },
                );
                route.get("/_import/{resource}/template", csv::template::<U>);
                route.post(
                    "/_import/{resource}",
                    |auth: Auth<U>, panel: Inject<Panel<U>>, params: Params<String>, request: Request| async move {
                        let slug = params.0.clone();
                        let result = csv::import(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    },
                );
            });
            route.get("/", shell::show::<U>);
            route.get("/{*rest}", shell::show::<U>);
        });
    });
}
