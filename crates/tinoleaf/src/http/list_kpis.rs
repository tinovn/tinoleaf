//! `GET {path}/_list-kpis/{resource}` (`schema/v1` 1.20): fixed business KPI values above a
//! resource's list table.
//!
//! Security check order:
//! `401` (unauthenticated) -> `403` (`!panel.can_access(user)`) -> `404` (unknown resource or
//! resource does not declare `list_kpis`) -> `403` (`!R::can_view_any(user)`) -> `200 ListKpisData`.
//! Individual tile failures and batch failures are reported once via `laravel::report` and returned
//! as `{"id": "...", "error": true}` inside `200 ListKpisData`, never exposing raw SQL or errors.

use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::Json;
use laravel::routing::Params;

use super::support::{current_user, forbidden, not_found};
use crate::panel::Panel;
use crate::schema::ListKpisData;

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(slug): Params<String>,
) -> laravel::Result<Json<ListKpisData>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    if !resource.has_list_kpis() {
        return Err(not_found());
    }
    if !resource.can_view_any(&user) {
        return Err(forbidden());
    }
    let data = resource.list_kpis_data(&panel, Arc::new(user)).await?;
    Ok(Json(data))
}
