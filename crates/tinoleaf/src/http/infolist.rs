//! `GET {path}/_infolist/{resource}/{key}`: one record for the view page, only the entries the resource
//! declares (`schema/v1/http-contract.md`). A resource without an infolist has no view page (`404`); the record is
//! read like `_records` (`view_any`, then `query(user)`, then `view`), so a record outside the user's scope is
//! `404` and one they may not view is `403`.

use laravel::auth::{Auth, Authenticatable};
use laravel::container::Inject;
use laravel::http::Json;
use laravel::routing::Params;

use super::support::{current_user, not_found};
use crate::panel::Panel;
use crate::schema::InfolistRecord;

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Inject<Panel<U>>,
    Params((slug, key)): Params<(String, String)>,
) -> laravel::Result<Json<InfolistRecord>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    Ok(Json(resource.infolist_record(&panel, &user, &key).await?))
}
