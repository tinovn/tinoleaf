//! The panel's routes, all in the app's `web` group (session, cookies, CSRF), under the panel's path.
//! `schema/v1/http-contract.md` is the contract they follow.

mod access;
pub(crate) mod actions;
pub(crate) mod auth;
pub(crate) mod cell_edit;
pub(crate) mod conflict;
mod conflict_error;
pub(crate) mod csv;
pub(crate) mod custom_pages;
pub(crate) mod headers;
mod infolist;
mod known_browser;
mod list_kpis;
mod notifications;
pub(crate) mod options;
pub(crate) mod options_access;
mod password_reset;
mod profile;
pub(crate) mod record_title;
pub(crate) mod records;
pub(crate) mod relations;
pub(crate) mod reorder_access;
pub(crate) mod repeater_write;
pub(crate) mod rows;
pub(crate) mod saved_views;
mod schema_page;
pub(crate) mod search;
mod shell;
pub(crate) mod support;
mod table_preferences;
pub(crate) mod trash;
pub(crate) mod uploads;
mod widgets;

use laravel::auth::{Auth, Authenticatable};
use laravel::container::Registrar;
use laravel::http::Request;
use laravel::routing::Params;
use serde::Serialize;
use std::sync::Arc;

use crate::panel::{Panel, Panels};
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

/// A route handler with the panel it was registered for, not one looked up by type in the container, so
/// that an app can serve several panels of one user type.
macro_rules! on_panel {
    ($panel:ident, |$($arg:ident: $ty:ty),*| $body:expr) => {{
        let $panel = $panel.clone();
        move |$($arg: $ty),*| {
            let $panel = $panel.clone();
            async move { $body }
        }
    }};
}

pub(crate) fn register<U: Authenticatable + Serialize>(app: &mut Registrar, panel: Arc<Panel<U>>, panels: Arc<Panels>) {
    let path = panel.path.clone();
    // In the `web` group (outermost there), for the errors of the session, CSRF and auth layers, and in
    // the global middleware, for what the router answers before any group runs (`405`).
    let headers = SecurityHeaders {
        path: path.clone(),
        policy: panel.content_sources.policy(),
    };
    app.middleware().prepend(headers.clone());
    app.middleware().web(move |web| {
        web.prepend(headers);
    });
    let find_user = panels.two_factor::<U>();
    let two_factor = find_user.is_some();
    if let Some(setup) = &panel.password_reset
        && panels.first_password_reset::<U>(&panel.id)
    {
        (setup.users.register)(app);
    }
    app.routing().web(move |route| {
        route.prefix(&path).group(|route| {
            route.post(
                "/_login",
                on_panel!(panel, |auth: Auth<U>, request: Request| auth::login(
                    auth, panel, two_factor, request
                )
                .await),
            );
            if let Some(provider) = panel.sign_in.clone() {
                let panel = panel.clone();
                route.post("/_login/2fa", move |auth: Auth<U>, request: Request| {
                    auth::provider_two_factor(auth, panel.clone(), provider.clone(), request)
                });
            } else if let Some(find_user) = find_user {
                route.post(
                    "/_login/2fa",
                    on_panel!(panel, |auth: Auth<U>, request: Request| auth::login_two_factor(
                        auth, panel, find_user, request
                    )
                    .await),
                );
            }
            route.post(
                "/_logout",
                on_panel!(panel, |auth: Auth<U>, request: Request| auth::logout(
                    auth, panel, request
                )
                .await),
            );
            // Always routed, so that a panel without it answers `404` rather than the shell's `405`.
            route.post(
                "/_forgot-password",
                on_panel!(panel, |request: Request| password_reset::forgot(panel, request).await),
            );
            route.post(
                "/_reset-password",
                on_panel!(panel, |request: Request| password_reset::reset(panel, request).await),
            );
            route.middleware(PanelAccess::new(panel.clone())).group(|route| {
                route.get("/_me", on_panel!(panel, |auth: Auth<U>| auth::me(auth, panel).await));
                if panel.profile.is_some() {
                    route.post(
                        "/_profile/password",
                        on_panel!(panel, |auth: Auth<U>, request: Request| profile::change_password(
                            auth, panel, request
                        )
                        .await),
                    );
                    route.post(
                        "/_profile/2fa/setup",
                        on_panel!(panel, |auth: Auth<U>, request: Request| profile::two_factor_setup(
                            auth, panel, request
                        )
                        .await),
                    );
                    route.post(
                        "/_profile/2fa/confirm",
                        on_panel!(panel, |auth: Auth<U>, request: Request| profile::two_factor_confirm(
                            auth, panel, request
                        )
                        .await),
                    );
                    route.post(
                        "/_profile/2fa/recovery-codes",
                        on_panel!(panel, |auth: Auth<U>, request: Request| profile::recovery_codes(
                            auth, panel, request
                        )
                        .await),
                    );
                    route.delete(
                        "/_profile/2fa",
                        on_panel!(panel, |auth: Auth<U>, request: Request| profile::two_factor_disable(
                            auth, panel, request
                        )
                        .await),
                    );
                    route.get(
                        "/_profile/sessions",
                        on_panel!(panel, |auth: Auth<U>, request: Request| profile::sessions(
                            auth, panel, request
                        )
                        .await),
                    );
                    route.post(
                        "/_profile/sessions/revoke-others",
                        on_panel!(panel, |auth: Auth<U>, request: Request| profile::revoke_other_sessions(
                            auth, panel, request
                        )
                        .await),
                    );
                }
                // Every panel data route translates framework `422` messages via `translate_result`.
                route.get("/_schema", {
                    let (panel, panels) = (panel.clone(), panels.clone());
                    move |auth: Auth<U>, request: Request| {
                        let (panel, panels) = (panel.clone(), panels.clone());
                        async move {
                            let result = schema_page::show(auth, panel.clone(), &panels, request).await;
                            translate_result(&panel, None, None, result)
                        }
                    }
                });
                route.get(
                    "/_rows/{resource}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>, request: Request| {
                        let slug = params.0.clone();
                        let result = rows::show(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.post(
                    "/_records/{resource}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>, request: Request| {
                        let slug = params.0.clone();
                        let result = records::create(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.post(
                    "/_records/{resource}/_reorder",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>, request: Request| {
                        let slug = params.0.clone();
                        let result = records::reorder(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.get(
                    "/_records/{resource}/{key}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<(String, String)>| {
                        let slug = params.0.0.clone();
                        let result = records::show(auth, panel.clone(), params).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.get(
                    "/_infolist/{resource}/{key}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<(String, String)>| {
                        let slug = params.0.0.clone();
                        let result = infolist::show(auth, panel.clone(), params).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.patch(
                    "/_records/{resource}/{key}/_cell",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        let slug = params.0.0.clone();
                        let result = cell_edit::edit(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.patch(
                    "/_records/{resource}/{key}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        let slug = params.0.0.clone();
                        let result = records::edit(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.delete(
                    "/_records/{resource}/{key}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<(String, String)>| {
                        let slug = params.0.0.clone();
                        let result = records::delete(auth, panel.clone(), params).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.post(
                    "/_action/{resource}/{action}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        let (slug, action) = params.0.clone();
                        let result = actions::run(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), Some(&action), result)
                    }),
                );
                route.get(
                    "/_options/{resource}/{name}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        let slug = params.0.0.clone();
                        let result = options::show(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.post(
                    "/_options/{resource}/{name}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        let slug = params.0.0.clone();
                        let result = options::server_options(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.get(
                    "/_widgets/{id}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>, request: Request| {
                        let result = widgets::show(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    }),
                );
                // Its only `422` is Tinoleaf's own message for a long `q`: nothing to translate.
                route.get(
                    "/_search",
                    on_panel!(panel, |auth: Auth<U>, request: Request| search::show(
                        auth, panel, request
                    )
                    .await),
                );
                // On a child's route the child's key is `{key}`, as on its own `_records` route, so that
                // `unique(.., ignore = route("key"))` in the child's input leaves the child itself out. A
                // child's form errors carry the child resource's labels only through its own pages; here
                // the framework's messages are translated without field labels.
                route.get(
                    "/_relations/{resource}/{parent}/{relation}/_rows",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String)>,
                                      request: Request| {
                        let result = relations::rows(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    }),
                );
                route.post(
                    "/_relations/{resource}/{parent}/{relation}/_records",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String)>,
                                      request: Request| {
                        let result = relations::create(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    }),
                );
                route.post(
                    "/_relations/{resource}/{parent}/{relation}/_reorder",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String)>,
                                      request: Request| {
                        let result = relations::reorder(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    }),
                );
                route.patch(
                    "/_relations/{resource}/{parent}/{relation}/_records/{key}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String, String)>,
                                      request: Request| {
                        let result = relations::update(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    }),
                );
                route.delete(
                    "/_relations/{resource}/{parent}/{relation}/_records/{key}",
                    on_panel!(
                        panel,
                        |auth: Auth<U>, params: Params<(String, String, String, String)>| {
                            relations::delete(auth, panel, params).await
                        }
                    ),
                );
                route.get(
                    "/_relations/{resource}/{parent}/{relation}/_attach-options",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String)>,
                                      request: Request| {
                        relations::attach_options(auth, panel, params, request).await
                    }),
                );
                route.post(
                    "/_relations/{resource}/{parent}/{relation}/_attach",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String)>,
                                      request: Request| {
                        relations::attach(auth, panel, params, request).await
                    }),
                );
                route.post(
                    "/_relations/{resource}/{parent}/{relation}/_detach",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String)>,
                                      request: Request| {
                        let result = relations::detach(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    }),
                );
                route.get(
                    "/_export/{resource}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>, request: Request| {
                        let slug = params.0.clone();
                        let result = csv::export(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.get(
                    "/_import/{resource}/template",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>| csv::template(
                        auth, panel, params
                    )
                    .await),
                );
                route.post(
                    "/_import/{resource}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>, request: Request| {
                        let slug = params.0.clone();
                        let result = csv::import(auth, panel.clone(), params, request).await;
                        translate_result(&panel, Some(&slug), None, result)
                    }),
                );
                route.post(
                    "/_uploads/{resource}/{field}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        uploads::stage(auth, panel, params, request).await
                    }),
                );
                route.get(
                    "/_uploads/{id}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>| uploads::show_staged(
                        auth, panel, params
                    )
                    .await),
                );
                route.get(
                    "/_files/{resource}/{key}/{field}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String)>,
                                      request: Request| {
                        uploads::show_file(auth, panel, params, request).await
                    }),
                );
                route.get(
                    "/_notifications",
                    on_panel!(panel, |auth: Auth<U>, request: Request| notifications::list(
                        auth, panel, request
                    )
                    .await),
                );
                route.post(
                    "/_notifications/read-all",
                    on_panel!(panel, |auth: Auth<U>| notifications::read_all(auth, panel).await),
                );
                route.post(
                    "/_notifications/{id}/read",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>| notifications::read(
                        auth, panel, params
                    )
                    .await),
                );
                // Per-user table preferences (schema v1.15).
                route.get(
                    "/_table-preferences/{table_key}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>| {
                        table_preferences::show(auth, panel, params).await
                    }),
                );
                route.put(
                    "/_table-preferences/{table_key}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>, request: Request| {
                        table_preferences::update(auth, panel, params, request).await
                    }),
                );
                route.delete(
                    "/_table-preferences/{table_key}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>| {
                        table_preferences::destroy(auth, panel, params).await
                    }),
                );
                // Preset tab counts and user-saved table shortcuts (schema v1.16).
                route.get(
                    "/_tab-counts/{resource}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>| {
                        saved_views::tab_counts(auth, panel, params).await
                    }),
                );
                // The numbers on the tabs of a record's page (schema v1.23).
                route.get(
                    "/_relation-counts/{resource}/{parent}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        relations::show_counts(auth, panel, params, request).await
                    }),
                );
                // Fixed business KPI strip above resource list tables (schema v1.20).
                route.get(
                    "/_list-kpis/{resource}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>| {
                        list_kpis::show(auth, panel, params).await
                    }),
                );
                route.get(
                    "/_views/{resource}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>| {
                        saved_views::index(auth, panel, params).await
                    }),
                );
                route.post(
                    "/_views/{resource}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<String>, request: Request| {
                        saved_views::store(auth, panel, params, request).await
                    }),
                );
                route.patch(
                    "/_views/{resource}/{id}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        saved_views::update(auth, panel, params, request).await
                    }),
                );
                route.delete(
                    "/_views/{resource}/{id}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<(String, String)>| {
                        saved_views::destroy(auth, panel, params).await
                    }),
                );
                // Custom pages (`kind = "custom"`, schema v1.14).
                route.get(
                    "/_pages/{page}/_tables/{block}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        let result = custom_pages::table_rows(auth, panel.clone(), params, request).await;
                        translate_result(&panel, None, None, result)
                    }),
                );
                route.get(
                    "/_pages/{page}/_forms/{block}",
                    on_panel!(panel, |auth: Auth<U>, params: Params<(String, String)>| {
                        custom_pages::show_form(auth, panel, params).await
                    }),
                );
                route.put(
                    "/_pages/{page}/_forms/{block}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        custom_pages::save_form(auth, panel, params, request).await
                    }),
                );
                route.get(
                    "/_pages/{page}/_forms/{block}/_options/{field}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String)>,
                                      request: Request| {
                        custom_pages::form_options(auth, panel, params, request).await
                    }),
                );
                route.post(
                    "/_pages/{page}/_forms/{block}/_options/{field}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String, String)>,
                                      request: Request| {
                        custom_pages::form_server_options(auth, panel, params, request).await
                    }),
                );
                route.post(
                    "/_pages/{page}/_actions/{action}",
                    on_panel!(panel, |auth: Auth<U>,
                                      params: Params<(String, String)>,
                                      request: Request| {
                        custom_pages::run_action(auth, panel, params, request).await
                    }),
                );
            });
            route.get(
                "/",
                on_panel!(panel, |request: Request| shell::show(panel, request).await),
            );
            route.get(
                "/{*rest}",
                on_panel!(panel, |request: Request| shell::show(panel, request).await),
            );
        });
    });
}
