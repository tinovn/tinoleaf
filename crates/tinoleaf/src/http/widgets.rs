//! `GET {path}/_widgets/{id}`: one widget's data (`schema/v1/http-contract.md` §4). A widget the user may
//! not see is `403`; a widget that fails is `500` with a plain message (the cause goes to the log and
//! the app's error reporters, not to the browser), and the other widgets still load.

use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::container::Inject;
use laravel::http::{IntoResponse, Json, Response, StatusCode};
use laravel::routing::Params;
use serde_json::json;

use super::support::{current_user, forbidden, not_found};
use crate::panel::Panel;

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Inject<Panel<U>>,
    Params(id): Params<String>,
) -> laravel::Result<Response> {
    let user = current_user(&auth).await?;
    let widget = panel
        .widgets
        .iter()
        .find(|widget| widget.0.id() == id)
        .ok_or_else(not_found)?;
    if !widget.0.visible(&user) {
        return Err(forbidden());
    }
    match widget.0.data(&panel, Arc::new(user)).await {
        Ok(data) => Ok(Json(data).into_response()),
        Err(error) if error.status().is_server_error() => {
            // The cause goes to the log and the app's reporters, once; the browser gets a plain answer.
            laravel::report(error.context(format!("Tinoleaf widget `{id}`")));
            let message = json!({ "message": "The widget could not be loaded." });
            Ok((StatusCode::INTERNAL_SERVER_ERROR, Json(message)).into_response())
        }
        Err(error) => Err(error),
    }
}
