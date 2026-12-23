//! `POST {path}/_action/{resource}/{action}` (`schema/v1/http-contract.md` §4): `bulk_delete` deletes the
//! selected records the user may delete and reports how many; `restore`, `bulk_restore`, `force_delete` and
//! `bulk_force_delete` are the trash actions (`trash::run`); any other name runs the resource's custom
//! action of that name, after its checks, in one transaction (none when `Resource::TRANSACTIONAL` is
//! `false`). Deletes and custom actions take only records outside the trash.

use std::collections::BTreeSet;
use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{IntoResponse, Json, Request, Response};
use laravel::model::Model;
use laravel::routing::Params;
use laravel::validation::{InvalidInput, ValidationError, invalid};

use super::records::{check_field_relations, merge_validation_result_with_deferred, prepare_action_data};
use super::support::{current_user, forbidden, locked, not_found, parse_key, writing};
use super::{conflict, options, trash};
use crate::action::{ActionContext, ResolvedAction, resolve_resource_action};
use crate::form::Form;
use crate::i18n::{Text, action_skipped_body, deleted_body, deleted_title, reason_too_short, trashed_title};
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{
    ActionConfirmKind, ActionRequest, ActionResult, CustomAction, Locale, Notification, NotificationStatus, RecordInput,
};

/// Most records one bulk action takes.
pub(crate) const MAX_IDS: usize = 100;

/// Longest reason a custom action takes, in characters.
const MAX_REASON_CHARS: usize = 1000;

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
    // Every selected record must be in the user's scope and outside the trash; one that is not is `404`,
    // like a missing one.
    let models = trash::live::<R>(user).find_many(keys).await?;
    if models.len() != ids.len() {
        return Err(not_found());
    }
    let selected = models.len();
    // All or nothing: a failure part way (a foreign key, say) rolls back the records already deleted.
    // Without a transaction the records deleted before the failure stay deleted.
    let mut gone = Vec::new();
    let deleted = writing::<R, _>(async || {
        let mut deleted = 0;
        for model in models {
            if R::can_delete(user, &model) {
                gone.extend(trash::delete::<R>(model).await?);
                deleted += 1;
            }
        }
        Ok(deleted)
    })
    .await;
    if deleted.is_ok() || !R::TRANSACTIONAL {
        trash::forget::<R>(&gone).await;
    }
    let deleted = deleted?;
    let skipped = selected - deleted;
    Ok(ActionResult {
        notification: Notification {
            status: if skipped == 0 {
                NotificationStatus::Success
            } else {
                NotificationStatus::Warning
            },
            title: if R::soft_delete_column().is_some() {
                trashed_title(locale, deleted, selected)
            } else {
                deleted_title(locale, deleted, selected)
            },
            body: (skipped > 0).then(|| deleted_body(locale, skipped)),
        },
        redirect: None,
        fill_form: serde_json::Map::new(),
    })
}

/// A custom action of `R`, checked in this order: the action exists (`404`); `view_any` (`403`); the
/// record in `query(user)` (`404`) or the batch (`422` on its size, `404` for the whole batch when one
/// key is out of scope); `can_run` (`403`, before any input is looked at); the reason and the dialog
/// fields (`422`). The handler runs in one transaction on the model's connection (none when
/// `R::TRANSACTIONAL` is `false`); a single-record handler that moves the record out of `query(user)` is
/// rolled back with `403`.
pub(crate) async fn custom<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    name: &str,
    request: &Request,
) -> laravel::Result<ActionResult> {
    let action = resolve_resource_action::<R>(name).ok_or_else(not_found)?;
    // Link actions navigate directly via `<a href>` and are never runnable via `POST _action`.
    if matches!(&action, ResolvedAction::Record(record) if record.is_link())
        || matches!(&action, ResolvedAction::Header(header) if header.schema().link)
    {
        return Err(not_found());
    }
    if !R::can_view_any(&user) {
        return Err(forbidden());
    }
    // `ActionRequest` keeps `data` as free JSON, which request input cannot read: decode it by hand.
    // Pull `expected_version` aside first so a bad token never answers `422` before `404` / `403`.
    let mut raw: RecordInput = request.json()?;
    let raw_expected_version = raw.remove("expected_version");
    let body: ActionRequest = serde_json::from_value(serde_json::Value::Object(raw))
        .map_err(|err| ValidationError::Invalid(InvalidInput::new().with("body", err.to_string())))?;
    let data = body.data.unwrap_or_default();
    match action {
        ResolvedAction::Record(action) => {
            let raw_key = body.key.as_deref().ok_or_else(not_found)?;
            let key = parse_key::<<R::Model as Model>::Key>(raw_key).ok_or_else(not_found)?;
            writing::<R, _>(async || {
                let query = trash::live::<R>(&user);
                let query = if R::CONFLICT_CHECK { locked::<R>(query) } else { query };
                let model = query.find(key.clone()).await?.ok_or_else(not_found)?;
                if !action.can_run(&user, &model) {
                    return Err(forbidden());
                }
                let mut version_holder = serde_json::Map::new();
                if let Some(val) = raw_expected_version {
                    version_holder.insert("expected_version".to_owned(), val);
                }
                let expected_version =
                    conflict::extract_expected_version(panel.locale, &mut version_holder, "expected_version")?;
                if R::CONFLICT_CHECK
                    && let Some(expected) = expected_version
                {
                    let current_version = conflict::compute_record_version::<R>(&panel.id, &model).await?;
                    if !conflict::versions_match(&expected, &current_version) {
                        let err = conflict::build_action_conflict_error::<R>(
                            panel,
                            &user,
                            &model,
                            current_version,
                            &expected,
                        )
                        .await?;
                        return Err(conflict::abort_conflict(err));
                    }
                }
                let reason = checked_reason(panel.locale, action.schema(), body.reason.as_deref())?;
                let prepared = prepare_action_data(panel.locale, action.fields(), data)?;
                let input = merge_validation_result_with_deferred(
                    action.validate_input(Some(request), Some(&prepared.body)).await,
                    prepared.deferred_errors,
                    "data.",
                )?;
                check_field_relations(panel, &*user, action.fields(), &prepared.body).await?;
                options::check_field_options(
                    panel.locale,
                    Arc::clone(&user),
                    Some(raw_key),
                    &prepared.body,
                    &prepared.option_checks,
                )
                .await?;
                let ctx = context(panel, &user, reason);
                let outcome = action.run(ctx, model, input).await?;
                if R::query(&user).find(key).await?.is_none() {
                    return Err(forbidden());
                }
                let mut result = outcome.into_result();
                if !result.fill_form.is_empty() {
                    let allowed: BTreeSet<String> = R::form(Form::new())
                        .into_spec()
                        .fields
                        .into_iter()
                        .map(|field| field.schema.name)
                        .collect();
                    result.fill_form.retain(|field, _| allowed.contains(field));
                }
                Ok(result)
            })
            .await
        }
        ResolvedAction::Bulk(action) => {
            let ids: BTreeSet<String> = body.ids.into_iter().collect();
            if ids.is_empty() || ids.len() > MAX_IDS {
                invalid!(ids => Text::IdsCount.get(panel.locale));
            }
            let keys = ids
                .iter()
                .map(|id| parse_key::<<R::Model as Model>::Key>(id))
                .collect::<Option<Vec<_>>>()
                .ok_or_else(not_found)?;
            let models = trash::live::<R>(&user).find_many(keys).await?;
            if models.len() != ids.len() {
                return Err(not_found());
            }
            let selected = models.len();
            let allowed: Vec<R::Model> = models
                .into_iter()
                .filter(|model| action.can_run(&user, model))
                .collect();
            let skipped = selected - allowed.len();
            if allowed.is_empty() {
                return Ok(ActionResult {
                    notification: Notification {
                        status: NotificationStatus::Warning,
                        title: Text::ActionNoneAllowed.get(panel.locale).to_owned(),
                        body: None,
                    },
                    redirect: None,
                    fill_form: serde_json::Map::new(),
                });
            }
            let reason = checked_reason(panel.locale, action.schema(), body.reason.as_deref())?;
            let prepared = prepare_action_data(panel.locale, action.fields(), data)?;
            let input = merge_validation_result_with_deferred(
                action.validate_input(Some(request), Some(&prepared.body)).await,
                prepared.deferred_errors,
                "data.",
            )?;
            check_field_relations(panel, &*user, action.fields(), &prepared.body).await?;
            options::check_field_options(
                panel.locale,
                Arc::clone(&user),
                None,
                &prepared.body,
                &prepared.option_checks,
            )
            .await?;
            let ctx = context(panel, &user, reason);
            let mut result = writing::<R, _>(async move || {
                let mut result = action.run_batch(ctx, allowed, input).await?.into_result();
                result.fill_form.clear();
                Ok(result)
            })
            .await?;
            if skipped > 0 {
                let note = action_skipped_body(panel.locale, skipped);
                let notification = &mut result.notification;
                notification.body = Some(match notification.body.take() {
                    Some(body) => format!("{body} {note}"),
                    None => note,
                });
                if notification.status == NotificationStatus::Success {
                    notification.status = NotificationStatus::Warning;
                }
            }
            Ok(result)
        }
        ResolvedAction::Header(action) => {
            if !action.can_run(&user) {
                return Err(forbidden());
            }
            let reason = checked_reason(panel.locale, action.schema(), body.reason.as_deref())?;
            let prepared = prepare_action_data(panel.locale, action.fields(), data)?;
            let input = merge_validation_result_with_deferred(
                action.validate_input(Some(request), Some(&prepared.body)).await,
                prepared.deferred_errors,
                "data.",
            )?;
            check_field_relations(panel, &*user, action.fields(), &prepared.body).await?;
            options::check_field_options(
                panel.locale,
                Arc::clone(&user),
                None,
                &prepared.body,
                &prepared.option_checks,
            )
            .await?;
            let ctx = context(panel, &user, reason);
            writing::<R, _>(async move || {
                let mut result = action.run(ctx, input).await?.into_result();
                result.fill_form.clear();
                Ok(result)
            })
            .await
        }
    }
}

/// The trimmed reason: at most 1,000 characters, and at least `min_reason` (1 when unset) for an action
/// whose confirmation asks for one. `422` on `reason` otherwise.
pub(crate) fn checked_reason(
    locale: Locale,
    schema: &CustomAction,
    reason: Option<&str>,
) -> laravel::Result<Option<String>> {
    let reason = reason.map(str::trim).filter(|reason| !reason.is_empty());
    let length = reason.map_or(0, |reason| reason.chars().count());
    if length > MAX_REASON_CHARS {
        invalid!(reason => Text::ReasonTooLong.get(locale));
    }
    if let Some(confirm) = &schema.confirm
        && confirm.kind == ActionConfirmKind::Reason
    {
        let min = confirm.min_reason.unwrap_or(1);
        if length < usize::from(min) {
            invalid!(reason => reason_too_short(locale, min));
        }
    }
    Ok(reason.map(str::to_owned))
}

pub(crate) fn context<U>(panel: &Panel<U>, user: &Arc<U>, reason: Option<String>) -> ActionContext<U> {
    ActionContext {
        user: Arc::clone(user),
        locale: panel.locale,
        timezone: panel.timezone.clone(),
        reason,
    }
}

pub(crate) async fn run<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, action)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Response> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    if action == "bulk_delete" {
        return Ok(Json(resource.bulk_delete(&user, panel.locale, &request).await?).into_response());
    }
    if trash::is_trash_action(&action) {
        return Ok(Json(resource.trash_action(&user, panel.locale, &action, &request).await?).into_response());
    }
    conflict::into_json_response(resource.custom_action(&panel, Arc::new(user), &action, &request).await)
}
