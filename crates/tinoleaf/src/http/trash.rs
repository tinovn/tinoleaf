//! Soft deletes (`schema/v1/http-contract.md` §4): which records each path reads, moving a record to the
//! trash on delete, and the `restore`, `bulk_restore`, `force_delete` and `bulk_force_delete` actions.
//!
//! Lists (by default), choices, relationship titles, table widgets, deletes and custom actions read only
//! records outside the trash. The edit and view pages open any record of `query(user)`, flagged when it is
//! in the trash. Restore and force delete take only records in the trash.

use std::collections::BTreeSet;

use laravel::db::{Builder, is_foreign_key_violation};
use laravel::http::Request;
use laravel::model::{Model, UpdateBuilder};
use laravel::time::Timestamp;
use laravel::validation::invalid;
use serde_json::{Map, Value};

use super::actions::{BulkInput, MAX_IDS};
use super::support::{fields_and_key, forbidden, not_found, parse_key, writing};
use super::uploads;
use crate::form::Form;
use crate::i18n::{Text, force_deleted_body, force_deleted_title, restored_body, restored_title};
use crate::resource::Resource;
use crate::schema::{ActionResult, BulkAction, Locale, Notification, NotificationStatus, RowAction, RowCan};
use crate::table::Table;

/// Body of `restore` and `force_delete` (`ActionRequest`): only `key` is read.
#[laravel::input]
#[validate(anyone)]
pub(crate) struct KeyInput {
    pub key: Option<String>,
}

/// `R::query(user)` without the records in the trash.
pub(crate) fn live<R: Resource>(user: &R::User) -> Builder<R::Model> {
    let query = R::query(user);
    match R::soft_delete_column() {
        Some(column) => query.filter(column.is_null()),
        None => query,
    }
}

/// Whether `model` is in the trash.
pub(crate) fn is_trashed<R: Resource>(model: &R::Model) -> bool {
    R::soft_delete_column().is_some_and(|column| column.get(model).is_some())
}

/// Sets `_can.trashed`, and for a record in the trash `_can.restore` and `_can.force_delete`: each only
/// when the table offers the row action and the policy allows it.
pub(crate) fn fill_can<R: Resource>(can: &mut RowCan, user: &R::User, model: &R::Model, actions: &[RowAction]) {
    can.trashed = is_trashed::<R>(model);
    can.restore = can.trashed && actions.contains(&RowAction::Restore) && R::can_restore(user, model);
    can.force_delete = can.trashed && actions.contains(&RowAction::ForceDelete) && R::can_force_delete(user, model);
}

/// Deletes one record: into the trash on a resource with soft deletes, else through `R::delete`. A
/// record deleted for good gives back its fields, so its files go once the write is kept
/// ([`uploads::forget`]).
pub(crate) async fn delete<R: Resource>(mut model: R::Model) -> laravel::Result<Option<Map<String, Value>>> {
    match R::soft_delete_column() {
        Some(column) => UpdateBuilder::new(&mut model)
            .set(column, Timestamp::now())
            .await
            .map(|()| None),
        None => {
            let (fields, _) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
            R::delete(model).await?;
            Ok(Some(fields))
        }
    }
}

/// Removes the files of records of `R` deleted for good.
pub(crate) async fn forget<R: Resource>(records: &[Map<String, Value>]) {
    if !records.is_empty() {
        uploads::forget(R::SLUG, &R::form(Form::new()).into_spec().fields, records).await;
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Operation {
    Restore,
    ForceDelete,
}

/// Whether `name` is one of the four built-in trash actions, which `run` answers.
pub(crate) fn is_trash_action(name: &str) -> bool {
    matches!(name, "restore" | "bulk_restore" | "force_delete" | "bulk_force_delete")
}

/// One of the four trash actions, checked in this order: the resource has soft deletes and the table
/// declares the action (`404`); `view_any` (`403`); the body (`422` on the batch size) and the records,
/// among those of `query(user)` in the trash (`404`, for the whole batch when one key is not); the policy
/// before any write (`403` for one record; skipped and reported for a batch); then one transaction (none when
/// `R::TRANSACTIONAL` is `false`). A force delete that a foreign key refuses is rolled back with `409`.
pub(crate) async fn run<R: Resource>(
    user: &R::User,
    locale: Locale,
    name: &str,
    request: &Request,
) -> laravel::Result<ActionResult> {
    let table = R::table(Table::new()).into_spec();
    let (operation, bulk, declared) = match name {
        "restore" => (
            Operation::Restore,
            false,
            table.schema.actions.contains(&RowAction::Restore),
        ),
        "force_delete" => (
            Operation::ForceDelete,
            false,
            table.schema.actions.contains(&RowAction::ForceDelete),
        ),
        "bulk_restore" => (
            Operation::Restore,
            true,
            table.schema.bulk_actions.contains(&BulkAction::BulkRestore),
        ),
        "bulk_force_delete" => (
            Operation::ForceDelete,
            true,
            table.schema.bulk_actions.contains(&BulkAction::BulkForceDelete),
        ),
        _ => return Err(not_found()),
    };
    let Some(column) = R::soft_delete_column().filter(|_| declared) else {
        return Err(not_found());
    };
    if !R::can_view_any(user) {
        return Err(forbidden());
    }
    let in_trash = R::query(user).filter(column.is_not_null());
    let models = if bulk {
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
        let models = in_trash.find_many(keys).await?;
        if models.len() != ids.len() {
            return Err(not_found());
        }
        models
    } else {
        let body: KeyInput = request.validate().await?;
        let key = body
            .key
            .as_deref()
            .and_then(parse_key::<<R::Model as Model>::Key>)
            .ok_or_else(not_found)?;
        vec![in_trash.find(key).await?.ok_or_else(not_found)?]
    };
    let allowed = |model: &R::Model| match operation {
        Operation::Restore => R::can_restore(user, model),
        Operation::ForceDelete => R::can_force_delete(user, model),
    };
    if !bulk && !models.iter().all(allowed) {
        return Err(forbidden());
    }
    let selected = models.len();
    let mut gone = Vec::new();
    let done = writing::<R, _>(async || {
        let mut done = 0;
        for mut model in models {
            if !allowed(&model) {
                continue;
            }
            match operation {
                Operation::Restore => {
                    UpdateBuilder::new(&mut model).set(column, None::<Timestamp>).await?;
                }
                Operation::ForceDelete => {
                    let (fields, _) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
                    R::delete(model).await?;
                    gone.push(fields);
                }
            }
            done += 1;
        }
        Ok(done)
    })
    .await;
    // Without a transaction the records deleted before a failure stay deleted.
    if done.is_ok() || !R::TRANSACTIONAL {
        forget::<R>(&gone).await;
    }
    let done = done.map_err(|error| {
        if operation == Operation::ForceDelete && is_foreign_key_violation(&error) {
            laravel::abort_with(409, Text::ForceDeleteConflict.get(locale))
        } else {
            error
        }
    })?;
    let skipped = selected - done;
    let (title, body) = match operation {
        Operation::Restore => (
            restored_title(locale, done, selected),
            (skipped > 0).then(|| restored_body(locale, skipped)),
        ),
        Operation::ForceDelete => (
            force_deleted_title(locale, done, selected),
            (skipped > 0).then(|| force_deleted_body(locale, skipped)),
        ),
    };
    Ok(ActionResult {
        notification: Notification {
            status: if skipped == 0 {
                NotificationStatus::Success
            } else {
                NotificationStatus::Warning
            },
            title,
            body,
        },
        redirect: None,
        fill_form: serde_json::Map::new(),
    })
}
