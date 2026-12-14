//! `POST {path}/_action/{resource}/bulk_delete`: deletes the selected records the user may delete and
//! reports how many (`schema/v1/http-contract.md` §4). Other actions come in 0.2.0: `404`.

use std::collections::BTreeSet;

use laravel::auth::{Auth, Authenticatable};
use laravel::container::Inject;
use laravel::http::{Json, Request};
use laravel::model::Model;
use laravel::routing::Params;
use laravel::validation::invalid;

use super::support::{current_user, forbidden, not_found, parse_key, transaction};
use crate::i18n::{Text, deleted_body, deleted_title};
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{ActionResult, Locale, Notification, NotificationStatus};

/// Most records one bulk action takes.
const MAX_IDS: usize = 100;

/// Body of a bulk action (`BulkActionRequest`). `ids` is optional here so that a missing one gets
/// Tinoleaf's message in the panel's language.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct BulkInput {
    pub ids: Option<Vec<String>>,
}

pub(crate) async fn bulk_delete<R: Resource>(
    user: &R::User,
    locale: Locale,
    request: &Request,
) -> laravel::Result<ActionResult> {
    if !R::can_view_any(user) {
        return Err(forbidden());
    }
    let body: BulkInput = request.validate().await?;
    let ids: BTreeSet<String> = body.ids.unwrap_or_default().into_iter().collect();
    if ids.is_empty() || ids.len() > MAX_IDS {
        invalid!(ids => Text::IdsCount.get(locale));
    }
    let keys = ids
        .iter()
        .map(|id| parse_key::<<R::Model as Model>::Key>(id))
        .collect::<Option<Vec<_>>>()
        .ok_or_else(not_found)?;
    // Every selected record must be in the user's scope; one that is not is `404`, like a missing one.
    let models = R::query(user).find_many(keys).await?;
    if models.len() != ids.len() {
        return Err(not_found());
    }
    let selected = models.len();
    // All or nothing: a failure part way (a foreign key, say) rolls back the records already deleted.
    let deleted = transaction::<R::Model, _>(async || {
        let mut deleted = 0;
        for model in models {
            if R::can_delete(user, &model) {
                R::delete(model).await?;
                deleted += 1;
            }
        }
        Ok(deleted)
    })
    .await?;
    let skipped = selected - deleted;
    Ok(ActionResult {
        notification: Notification {
            status: if skipped == 0 {
                NotificationStatus::Success
            } else {
                NotificationStatus::Warning
            },
            title: deleted_title(locale, deleted, selected),
            body: (skipped > 0).then(|| deleted_body(locale, skipped)),
        },
        redirect: None,
    })
}

pub(crate) async fn run<U: Authenticatable>(
    auth: Auth<U>,
    panel: Inject<Panel<U>>,
    Params((slug, action)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Json<ActionResult>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    if action != "bulk_delete" {
        return Err(not_found());
    }
    Ok(Json(resource.bulk_delete(&user, panel.locale, &request).await?))
}
