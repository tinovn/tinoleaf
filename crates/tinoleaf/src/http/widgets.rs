//! `GET {path}/_widgets/{id}`: one widget's data (`schema/v1/http-contract.md` §4). A widget the user may
//! not see is `403`, before `?range=` is read; a range the widget does not declare (any range for a widget
//! other than a chart) is `422`; a widget that fails is `500` with a plain message (the cause goes to the
//! log and the app's error reporters, not to the browser), and the other widgets still load.

use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{IntoResponse, Json, Request, Response, StatusCode};
use laravel::routing::Params;
use laravel::validation::invalid;
use serde_json::json;

use super::support::{current_user, forbidden, not_found};
use crate::i18n::Text;
use crate::panel::Panel;
use crate::widget::PeriodQuery;

#[laravel::query]
pub(crate) struct WidgetQuery {
    /// A chart's range key; blank or absent means its default range.
    pub range: Option<String>,
    /// Dashboard period preset (`today`, `7d`, `30d`, `quarter`, `year`) or `custom`.
    pub period: Option<String>,
    /// Inclusive local start date (`YYYY-MM-DD`) when `period=custom`.
    pub from: Option<String>,
    /// Inclusive local end date (`YYYY-MM-DD`) when `period=custom`.
    pub to: Option<String>,
    /// Enable (`1`/`true`) or disable (`0`/`false`) comparison against the previous period.
    pub compare: Option<String>,
}

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(id): Params<String>,
    request: Request,
) -> laravel::Result<Response> {
    let user = current_user(&auth).await?;
    let (widget, page_allowed) = if let Some(widget) = panel.widgets.iter().find(|widget| widget.0.id() == id) {
        (widget.clone(), true)
    } else if let Some((page, widget)) = panel
        .custom_pages()
        .find_map(|page| page.find_widget(&id).map(|widget| (page, widget)))
    {
        (widget.clone(), page.allows(&user))
    } else if let Some((widget, allowed)) = panel.find_list_kpi_chart(&id, &user) {
        (widget, allowed)
    } else {
        return Err(not_found());
    };
    if !page_allowed || !widget.0.visible(&user) {
        return Err(forbidden());
    }
    let query: WidgetQuery = request.query().await?;
    let range = query.range.as_deref().filter(|range| !range.is_empty());
    if let Some(range) = range
        && !widget.0.accepts_range(range)
    {
        invalid!(range => Text::UnknownRange.get(panel.locale));
    }
    let period = match &panel.dashboard_period {
        Some(spec) => {
            let period_query = PeriodQuery {
                period: query.period.as_deref(),
                from: query.from.as_deref(),
                to: query.to.as_deref(),
                compare: query.compare.as_deref(),
            };
            Some(spec.resolve(&period_query, &panel.timezone, panel.locale)?)
        }
        None => None,
    };
    match widget.0.data_with_period(&panel, Arc::new(user), range, period).await {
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
