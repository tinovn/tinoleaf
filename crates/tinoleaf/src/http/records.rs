//! `_records`: read, create, update and delete one record (`schema/v1/http-contract.md` §4). A record is
//! always loaded through `R::query(user)`, so one outside the user's scope is `404` like a missing one.
//! Permissions are checked before the body is validated: a user who may not write never sees a `422`.
//! A write may only point a relationship at a record the user may list in the related resource, and must
//! leave the record inside `query(user)`; otherwise nothing is written. On a resource with soft deletes a
//! record in the trash still opens (flagged `_can.trashed`), but only one outside it is deleted, into the
//! trash. A `MultiSelect::belongs_to_many` field reads and saves its join table within the related
//! resource's `query(user)`: joined records the user may not see stay joined and out of sight.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{Created, Json, Request, Response, StatusCode};
use laravel::model::Model;
use laravel::routing::Params;
use laravel::validation::{InvalidInput, ValidatesRequest, ValidationError, invalid};
use serde_json::{Map, Value};
use std::sync::Arc;

use super::options::{self, PendingOptionCheck, extract_option_values};
use super::support::{
    current_user, fields_and_key, forbidden, locked, not_found, parse_key, related_titles, text, transaction, writing,
};
use super::{conflict, reorder_access, repeater_write, trash, uploads};
use crate::action::ActionContext;
use crate::field::{FieldSpec, evaluate_field_states, format_json_for_read, parse_json_input};
use crate::form::Form;
use crate::i18n::Text;
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{ColumnKind, FieldKind, Locale, Record, ReorderRequest, RowCan, Saved};
use crate::table::{ErasedBeforeReorder, ReorderSpec, Table};

/// The record of `R` that `raw` names, among the records the user may see.
pub(crate) async fn find<R: Resource>(user: &R::User, raw: &str) -> laravel::Result<R::Model> {
    let key = parse_key::<<R::Model as Model>::Key>(raw).ok_or_else(not_found)?;
    R::query(user).find(key).await?.ok_or_else(not_found)
}

/// A record the user may view (`view_any` and `view`), with what they may do with it.
pub(crate) async fn viewable<R: Resource>(user: &R::User, raw: &str) -> laravel::Result<(R::Model, RowCan)> {
    // `view_any` first: a user who may not list the resource learns nothing about which keys exist.
    if !R::can_view_any(user) {
        return Err(forbidden());
    }
    let model = find::<R>(user, raw).await?;
    if !R::can_view(user, &model) {
        return Err(forbidden());
    }
    let mut can = RowCan {
        view: false,
        update: R::can_update(user, &model),
        delete: R::can_delete(user, &model),
        restore: false,
        force_delete: false,
        trashed: false,
        actions: BTreeMap::new(),
        editable_columns: Vec::new(),
    };
    let actions = R::table(Table::new()).into_spec().schema.actions;
    trash::fill_can::<R>(&mut can, user, &model, &actions);
    // A record in the trash is not deleted again.
    can.delete &= !can.trashed;
    Ok((model, can))
}

/// A record's title: the value of the table's first column, past image columns as the list shows it, when
/// it is a text column of the model, else the resource label and the key (`Sản phẩm 12`).
pub(crate) fn title<R: Resource>(model: &R::Model) -> laravel::Result<String> {
    let (fields, key) = fields_and_key(model, <R::Model as Model>::META.key.name())?;
    let table = R::table(Table::new()).into_spec();
    let first = table
        .columns
        .iter()
        .find(|column| !matches!(column.schema.kind, ColumnKind::Image { .. }))
        .filter(|column| column.relation.is_none() && matches!(column.schema.kind, ColumnKind::Text { .. }))
        .and_then(|column| fields.get(column.source))
        .map(text)
        .filter(|title| !title.is_empty());
    Ok(first.unwrap_or_else(|| format!("{} {key}", R::label())))
}

/// The fields of the form, a relationship `select` as the related key in text plus its title.
pub(crate) async fn record<R: Resource>(panel: &Panel<R::User>, user: &R::User, raw: &str) -> laravel::Result<Record> {
    let (model, can) = viewable::<R>(user, raw).await?;
    let (fields, key) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
    let form = R::form(Form::new()).into_spec();
    let mut data = serde_json::Map::new();
    let mut labels = BTreeMap::new();
    let mut multi_labels = BTreeMap::new();
    for field in &form.fields {
        let name = field.schema.name.as_str();
        if let Some(titles) = joined_titles::<R>(panel, user, field, &model).await? {
            let keys = titles.iter().map(|(key, _)| Value::String(key.clone())).collect();
            data.insert(name.to_owned(), Value::Array(keys));
            let labels: BTreeMap<String, String> = titles.into_iter().filter_map(|(k, t)| Some((k, t?))).collect();
            if !labels.is_empty() {
                multi_labels.insert(name.to_owned(), labels);
            }
            continue;
        }
        let mut value = fields.get(name).cloned().unwrap_or(Value::Null);
        if matches!(field.schema.kind, FieldKind::Select { .. }) && !value.is_null() {
            value = Value::String(text(&value));
        }
        if let Some(storage) = field.json_storage {
            value = format_json_for_read(storage, value);
        }
        // A relationship `multi_select` on a list column: each chosen key's title, through the related resource.
        if let (Some(relation), Value::Array(items)) = (&field.relation, &value) {
            let keys: Vec<String> = items.iter().filter(|item| !item.is_null()).map(text).collect();
            if !keys.is_empty() {
                let found = related_titles(panel, user, relation, keys).await?;
                let titles: BTreeMap<String, String> = found
                    .into_iter()
                    .filter(|(_, title)| !title.is_null())
                    .map(|(key, title)| (key, text(&title)))
                    .collect();
                if !titles.is_empty() {
                    multi_labels.insert(name.to_owned(), titles);
                }
            }
        }
        if let (Some(relation), Value::String(related)) = (&field.relation, &value) {
            let title = related_titles(panel, user, relation, vec![related.clone()])
                .await?
                .remove(related);
            if let Some(title) = title.filter(|title| !title.is_null()) {
                labels.insert(name.to_owned(), text(&title));
            }
        }
        data.insert(name.to_owned(), value);
    }
    let files = uploads::record_files(&panel.path, R::SLUG, &key, &form.fields, &data);
    let version = if R::CONFLICT_CHECK {
        Some(conflict::compute_record_version::<R>(&panel.id, &model).await?)
    } else {
        None
    };
    Ok(Record {
        key,
        data,
        labels,
        multi_labels,
        files,
        can,
        version,
    })
}

/// For a `MultiSelect::belongs_to_many` field: the records joined to `model` that the user may list in the
/// related resource, in join order, each with its title (`None` when empty). `None` for any other field.
pub(crate) async fn joined_titles<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    field: &FieldSpec,
    model: &R::Model,
) -> laravel::Result<Option<Vec<(String, Option<String>)>>> {
    let (Some(join), Some(relation)) = (&field.join, &field.relation) else {
        return Ok(None);
    };
    let Some(table) = join.table::<R::Model>() else {
        return Ok(None);
    };
    let keys = table.keys(model).await?;
    let found = related_titles(panel, user, relation, keys.clone()).await?;
    let titles = keys
        .into_iter()
        .filter_map(|key| {
            let title = found.get(&key)?;
            let title = Some(text(title)).filter(|title| !title.is_empty());
            Some((key, title))
        })
        .collect();
    Ok(Some(titles))
}

/// Saves the join tables of the `MultiSelect::belongs_to_many` fields that `body` sends, inside the write's
/// transaction. Every key sent was checked to be a record the user may list (`check_relations`); keys the
/// user may see but the body leaves out are detached; keys the user may not see stay joined.
pub(crate) async fn save_joins<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    fields: &[FieldSpec],
    model: &R::Model,
    body: &serde_json::Map<String, Value>,
) -> laravel::Result<()> {
    for field in fields {
        let (Some(join), Some(relation), Some(value)) = (&field.join, &field.relation, body.get(&field.schema.name))
        else {
            continue;
        };
        let Some(table) = join.table::<R::Model>() else {
            continue;
        };
        let wanted: BTreeSet<String> = match value {
            Value::Null => BTreeSet::new(),
            Value::Array(items) => items.iter().filter(|item| !item.is_null()).map(text).collect(),
            other => BTreeSet::from([text(other)]),
        };
        let joined = table.keys(model).await?;
        let visible = related_titles(panel, user, relation, joined.clone()).await?;
        let detach = joined
            .iter()
            .filter(|key| visible.contains_key(*key) && !wanted.contains(*key))
            .cloned()
            .collect();
        let attach = wanted.into_iter().filter(|key| !joined.contains(key)).collect();
        table.detach(model, detach).await?;
        table.attach(model, attach).await?;
    }
    Ok(())
}

/// Titles of the records of `R` whose keys are `keys`, among those the user may see outside the trash, by
/// key.
pub(crate) async fn titles<R: Resource>(
    user: &R::User,
    title: &'static str,
    keys: Vec<String>,
) -> laravel::Result<HashMap<String, Value>> {
    let keys: Vec<<R::Model as Model>::Key> = keys.iter().filter_map(|key| parse_key(key)).collect();
    if keys.is_empty() {
        return Ok(HashMap::new());
    }
    let mut titles = HashMap::new();
    for model in trash::live::<R>(user).find_many(keys).await? {
        let (fields, key) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
        titles.insert(key, fields.get(title).cloned().unwrap_or(Value::Null));
    }
    Ok(titles)
}

/// Normalized write payload together with the visible, unlocked `options_using` checks to run after
/// `request.validate()`.
pub(crate) struct PreparedWrite {
    pub(crate) body: Map<String, Value>,
    pub(crate) option_checks: Vec<PendingOptionCheck>,
    pub(crate) deferred_errors: InvalidInput,
}

pub(crate) fn merge_deferred_errors(
    base: Option<InvalidInput>,
    deferred: InvalidInput,
    prefix: &str,
) -> Option<InvalidInput> {
    if deferred.errors().is_empty() {
        return base;
    }
    let mut out = base.unwrap_or_default();
    for (field, msgs) in deferred.errors() {
        let key = if prefix.is_empty() {
            field.clone()
        } else {
            format!("{prefix}{field}")
        };
        if !out.errors().contains_key(&key) {
            for msg in msgs {
                out.add(key.clone(), msg.clone());
            }
        }
    }
    Some(out)
}

pub(crate) async fn validate_with_deferred<In: serde::de::DeserializeOwned + ValidatesRequest + Send>(
    request: &Request,
    deferred: InvalidInput,
) -> laravel::Result<In> {
    match request.validate::<In>().await {
        Ok(input) => match merge_deferred_errors(None, deferred, "") {
            Some(invalid) => Err(ValidationError::Invalid(invalid).into()),
            None => Ok(input),
        },
        Err(ValidationError::Invalid(invalid)) => {
            let merged = merge_deferred_errors(Some(invalid), deferred, "").unwrap_or_default();
            Err(ValidationError::Invalid(merged).into())
        }
        Err(ValidationError::Failed(error)) => Err(error),
    }
}

pub(crate) fn merge_validation_result_with_deferred<T>(
    res: laravel::Result<T>,
    deferred: InvalidInput,
    prefix: &str,
) -> laravel::Result<T> {
    match res {
        Ok(val) => match merge_deferred_errors(None, deferred, prefix) {
            Some(invalid) => Err(ValidationError::Invalid(invalid).into()),
            None => Ok(val),
        },
        Err(err) => match err.downcast_ref::<InvalidInput>() {
            Some(invalid) => {
                let merged = merge_deferred_errors(Some(invalid.clone()), deferred, prefix).unwrap_or_default();
                Err(ValidationError::Invalid(merged).into())
            }
            None => Err(err),
        },
    }
}

/// Applies `disabled`, `visible_when`, `disabled_when`, `JsonInput`, and `Repeater` rules before
/// `request.validate()`.
///
/// Builds the merged state from `held` (on update) or each field's `default` (on create), overlaid with
/// submitted values of fields that are not statically `disabled`. Evaluates `visible_when` in topological
/// order (setting hidden fields to `null` in state), then `disabled_when` on that state. Any hidden or
/// locked field has its submitted value ignored (removed on update; replaced with `default` or removed on
/// create). Remaining `JsonInput` and `Repeater` fields are validated and normalized.
///
/// Returns the effective body map and pending `options_using` checks so downstream relation checks,
/// server-option checks, and join-table saves see the exact same values as `request.validate()`.
pub(crate) fn prepare_write(
    locale: Locale,
    fields: &[FieldSpec],
    request: &mut Request,
    held: Option<&Map<String, Value>>,
) -> laravel::Result<PreparedWrite> {
    let mut body: Map<String, Value> = request.json()?;
    let edits = prepare_field_map(locale, fields, &mut body, held, false)?;

    if !edits.removed.is_empty() || !edits.replaced.is_empty() {
        let removed = edits.removed;
        let replaced = edits.replaced;
        request.transform_input(move |input| {
            for name in &removed {
                input.remove(name);
            }
            for (name, value) in &replaced {
                input.insert(name.clone(), value.clone());
            }
        });
    }

    Ok(PreparedWrite {
        body,
        option_checks: edits.option_checks,
        deferred_errors: edits.deferred_errors,
    })
}

/// Applies `disabled`, `visible_when`, `disabled_when`, and `JsonInput` rules to a custom action dialog's
/// `data` map before typed input validation, relationship checks, and `options_using` checks. Action
/// dialogs have no stored record, so hidden or locked fields use their `default` (or are removed when unset).
pub(crate) fn prepare_action_data(
    locale: Locale,
    fields: &[FieldSpec],
    mut data: Map<String, Value>,
) -> laravel::Result<PreparedWrite> {
    if fields.is_empty() {
        return Ok(PreparedWrite {
            body: data,
            option_checks: Vec::new(),
            deferred_errors: InvalidInput::new(),
        });
    }
    let edits = prepare_field_map(locale, fields, &mut data, None, true)?;
    Ok(PreparedWrite {
        body: data,
        option_checks: edits.option_checks,
        deferred_errors: edits.deferred_errors,
    })
}

struct FieldMapEdits {
    removed: Vec<String>,
    replaced: Map<String, Value>,
    option_checks: Vec<PendingOptionCheck>,
    deferred_errors: InvalidInput,
}

fn prepare_field_map(
    locale: Locale,
    fields: &[FieldSpec],
    body: &mut Map<String, Value>,
    held: Option<&Map<String, Value>>,
    apply_default_on_static_disabled: bool,
) -> laravel::Result<FieldMapEdits> {
    let mut removed: Vec<String> = Vec::new();
    let mut replaced: Map<String, Value> = Map::new();
    let mut option_checks: Vec<PendingOptionCheck> = Vec::new();

    // A statically disabled field is never written from the request: the renderer does not send it, and a value a
    // client sends anyway is ignored, as for a field that `disabled_when` locks.
    for field in fields {
        if !field.schema.disabled {
            continue;
        }
        let name = &field.schema.name;
        if apply_default_on_static_disabled && held.is_none() {
            if let Some(default_value) = &field.schema.default {
                body.insert(name.clone(), default_value.clone());
                replaced.insert(name.clone(), default_value.clone());
            } else if body.remove(name).is_some() {
                removed.push(name.clone());
            }
        } else if body.remove(name).is_some() {
            removed.push(name.clone());
        }
    }

    let mut hidden_or_locked = vec![false; fields.len()];
    if fields
        .iter()
        .any(|field| field.schema.visible_when.is_some() || field.schema.disabled_when.is_some())
    {
        let mut state = merged_form_state(fields, body, held);
        let eval = evaluate_field_states(fields, &mut state);
        for (idx, field) in fields.iter().enumerate() {
            if eval.hidden[idx] || eval.locked[idx] {
                hidden_or_locked[idx] = true;
            }
            if field.schema.disabled {
                continue;
            }
            if !eval.hidden[idx] && !eval.locked[idx] {
                continue;
            }
            let name = &field.schema.name;
            if held.is_some() {
                body.remove(name);
                removed.push(name.clone());
            } else if let Some(default_value) = &field.schema.default {
                body.insert(name.clone(), default_value.clone());
                replaced.insert(name.clone(), default_value.clone());
            } else {
                body.remove(name);
                removed.push(name.clone());
            }
        }
    } else {
        for (idx, field) in fields.iter().enumerate() {
            hidden_or_locked[idx] = field.schema.disabled;
        }
    }

    let mut errors = InvalidInput::new();
    let mut deferred_errors = InvalidInput::new();
    for (idx, field) in fields.iter().enumerate() {
        let name = &field.schema.name;
        if let Some(storage) = field.json_storage {
            let Some(submitted) = body.get(name) else {
                continue;
            };
            match parse_json_input(locale, storage, submitted) {
                Ok(normalized) => {
                    body.insert(name.clone(), normalized.clone());
                    replaced.insert(name.clone(), normalized);
                }
                Err(message) => {
                    errors.add(name.clone(), message);
                }
            }
            continue;
        }
        if let FieldKind::Text {
            vn_format: Some(fmt),
            phone_e164,
            ..
        } = &field.schema.kind
            && !hidden_or_locked[idx]
            && let Some(submitted) = body.get(name).cloned()
        {
            match submitted {
                Value::Null => {}
                Value::String(raw) => {
                    if raw.trim().is_empty() {
                        body.insert(name.clone(), Value::Null);
                        replaced.insert(name.clone(), Value::Null);
                    } else {
                        match crate::vn_rules::normalize_vn_text(*fmt, *phone_e164, &raw) {
                            Ok(normalized) => {
                                let val = Value::String(normalized);
                                body.insert(name.clone(), val.clone());
                                replaced.insert(name.clone(), val);
                            }
                            Err(_) => {
                                errors.add(
                                    name.clone(),
                                    crate::vn_rules::vn_error_message(locale, *fmt, &field.schema.label),
                                );
                            }
                        }
                    }
                }
                _ => {
                    errors.add(name.clone(), crate::i18n::repeater::expect_string(locale));
                }
            }
            continue;
        }
        if let FieldKind::Radio { options, .. } = &field.schema.kind
            && !hidden_or_locked[idx]
            && let Some(submitted) = body.get(name).cloned()
        {
            match submitted {
                Value::Null => {}
                Value::String(s) => {
                    if !s.is_empty() && !options.iter().any(|o| o.value == s) {
                        deferred_errors.add(name.clone(), crate::i18n::Text::ChoiceNotAllowed.get(locale));
                    }
                }
                _ => {
                    deferred_errors.add(name.clone(), crate::i18n::Text::ChoiceNotAllowed.get(locale));
                    let fallback = Value::String(options.first().map(|o| o.value.clone()).unwrap_or_default());
                    replaced.insert(name.clone(), fallback.clone());
                    if apply_default_on_static_disabled {
                        body.insert(name.clone(), fallback);
                    }
                }
            }
            continue;
        }
        if let FieldKind::Repeater(rep) = &field.schema.kind {
            if hidden_or_locked[idx] {
                continue;
            }
            if let Some(submitted) = body.get(name) {
                let stored = held.and_then(|h| h.get(name));
                let target_errors = if submitted.is_array() {
                    &mut deferred_errors
                } else {
                    &mut errors
                };
                let normalized = repeater_write::normalize_repeater(
                    locale,
                    name,
                    field,
                    submitted,
                    stored,
                    &[],
                    target_errors,
                    &mut option_checks,
                );
                body.insert(name.clone(), normalized.clone());
                replaced.insert(name.clone(), normalized);
            } else if held.is_none() && (field.schema.required || rep.min_items.is_some_and(|min| min > 0)) {
                let _ = repeater_write::normalize_repeater(
                    locale,
                    name,
                    field,
                    &Value::Null,
                    None,
                    &[],
                    &mut deferred_errors,
                    &mut option_checks,
                );
            }
            continue;
        }
        if !hidden_or_locked[idx]
            && let Some(provider) = &field.options_provider
            && let Some(submitted) = body.get(name)
        {
            let values = extract_option_values(field, submitted);
            if !values.is_empty() {
                option_checks.push(PendingOptionCheck {
                    path: name.clone(),
                    provider: provider.clone(),
                    values,
                    item: None,
                    item_index: Vec::new(),
                });
            }
        }
    }
    if !errors.errors().is_empty() {
        return Err(errors.into());
    }

    Ok(FieldMapEdits {
        removed,
        replaced,
        option_checks,
        deferred_errors,
    })
}

/// Builds `OptionsContext.form` for save-time re-validation on `PATCH`: starts from the stored record's
/// declared form fields (so sibling fields omitted from a partial `PATCH` remain visible to `options_using`
/// callbacks) and overlays the normalized submitted body.
pub(crate) fn merged_context_form(
    fields: &[FieldSpec],
    body: &Map<String, Value>,
    held: &Map<String, Value>,
) -> Map<String, Value> {
    let mut form = Map::with_capacity(fields.len());
    for field in fields {
        let name = &field.schema.name;
        if let Some(submitted) = body.get(name) {
            form.insert(name.clone(), submitted.clone());
        } else if let Some(stored) = held.get(name) {
            form.insert(name.clone(), normalize_state_value(field, stored.clone()));
        }
    }
    form
}

/// Merged state used to evaluate `visible_when` and `disabled_when` on save: stored record values
/// (update) or field defaults (create / action dialog), overlaid with submitted values of fields that
/// are not statically `disabled`.
fn merged_form_state(
    fields: &[FieldSpec],
    submitted: &Map<String, Value>,
    held: Option<&Map<String, Value>>,
) -> Map<String, Value> {
    let mut state = Map::with_capacity(fields.len());
    for field in fields {
        let name = &field.schema.name;
        let base = match held {
            Some(stored) => normalize_state_value(field, stored.get(name).cloned().unwrap_or(Value::Null)),
            None => field.schema.default.clone().unwrap_or(Value::Null),
        };
        state.insert(name.clone(), base);
    }
    for field in fields {
        if field.schema.disabled {
            continue;
        }
        let name = &field.schema.name;
        if let Some(value) = submitted.get(name) {
            state.insert(name.clone(), normalize_state_value(field, value.clone()));
        }
    }
    state
}

pub(crate) fn normalize_state_value(field: &FieldSpec, value: Value) -> Value {
    if matches!(field.schema.kind, FieldKind::Select { .. } | FieldKind::Radio { .. })
        && !value.is_null()
        && !value.is_string()
    {
        return Value::String(text(&value));
    }
    value
}

/// Whether the record a request wrote is still there, so that its files stay too: after a success, and, on a
/// resource without a transaction, after a failure that came once the write function was done.
fn is_kept<R: Resource>(saved: &laravel::Result<String>, written: bool) -> bool {
    saved.is_ok() || (written && !R::TRANSACTIONAL)
}

pub(crate) async fn store<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    user_id: &str,
    request: &mut Request,
) -> laravel::Result<Saved> {
    if !R::can_create(&user) {
        return Err(forbidden());
    }
    let fields = R::form(Form::new()).into_spec().fields;
    let prepared = prepare_write(panel.locale, &fields, request, None)?;
    let files = uploads::prepare(panel, user_id, R::SLUG, &fields, request, None).await?;
    let input: R::CreateInput = validate_with_deferred(request, prepared.deferred_errors).await?;
    check_field_relations(panel, &user, &fields, &prepared.body).await?;
    options::check_field_options(
        panel.locale,
        Arc::clone(&user),
        None,
        &prepared.body,
        &prepared.option_checks,
    )
    .await?;
    files.copy().await?;
    let mut written = false;
    let saved = writing::<R, _>(async || {
        let model = R::create(input).await?;
        written = true;
        save_joins::<R>(panel, &user, &fields, &model, &prepared.body).await?;
        in_scope::<R>(&user, &model).await
    })
    .await;
    files.finish(is_kept::<R>(&saved, written)).await;
    Ok(Saved { key: saved? })
}

pub(crate) async fn update<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    user_id: &str,
    raw: &str,
    request: &mut Request,
) -> laravel::Result<Saved> {
    if R::CONFLICT_CHECK {
        if !R::can_view_any(&user) {
            return Err(forbidden());
        }
        let parsed_key = parse_key::<<R::Model as Model>::Key>(raw).ok_or_else(not_found)?;
        let mut copied_files: Option<uploads::FileChanges> = None;
        let mut written = false;
        let saved = writing::<R, _>(async || {
            let model = locked::<R>(R::query(&user))
                .find(parsed_key)
                .await?
                .ok_or_else(not_found)?;
            if !R::can_update(&user, &model) || trash::is_trashed::<R>(&model) {
                return Err(forbidden());
            }
            let mut raw_body: Map<String, Value> = request.json()?;
            let expected_version =
                conflict::extract_expected_version(panel.locale, &mut raw_body, "_expected_version")?;
            request.transform_input(|input| {
                input.remove("_expected_version");
            });
            let form = R::form(Form::new()).into_spec();
            if let Some(expected) = expected_version {
                let current_version = conflict::compute_record_version::<R>(&panel.id, &model).await?;
                if !conflict::versions_match(&expected, &current_version) {
                    let err = conflict::build_form_conflict_error::<R>(
                        panel,
                        &user,
                        &model,
                        &form,
                        current_version,
                        &expected,
                        &raw_body,
                    )
                    .await?;
                    return Err(conflict::abort_conflict(err));
                }
            }
            let fields = form.fields;
            let (held, _) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
            let prepared = prepare_write(panel.locale, &fields, request, Some(&held))?;
            let files = uploads::prepare(panel, user_id, R::SLUG, &fields, request, Some(&held)).await?;
            let input: R::UpdateInput = validate_with_deferred(request, prepared.deferred_errors).await?;
            check_field_relations(panel, &user, &fields, &prepared.body).await?;
            let form_for_options = merged_context_form(&fields, &prepared.body, &held);
            options::check_field_options(
                panel.locale,
                Arc::clone(&user),
                Some(raw),
                &form_for_options,
                &prepared.option_checks,
            )
            .await?;
            files.copy().await?;
            copied_files = Some(files);
            let model = R::update(model, input).await?;
            written = true;
            save_joins::<R>(panel, &user, &fields, &model, &prepared.body).await?;
            in_scope::<R>(&user, &model).await
        })
        .await;
        if let Some(files) = copied_files {
            files.finish(is_kept::<R>(&saved, written)).await;
        }
        return Ok(Saved { key: saved? });
    }

    let model = find::<R>(&user, raw).await?;
    if !R::can_update(&user, &model) {
        return Err(forbidden());
    }
    let fields = R::form(Form::new()).into_spec().fields;
    let (held, _) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
    let prepared = prepare_write(panel.locale, &fields, request, Some(&held))?;
    let files = uploads::prepare(panel, user_id, R::SLUG, &fields, request, Some(&held)).await?;
    let input: R::UpdateInput = validate_with_deferred(request, prepared.deferred_errors).await?;
    check_field_relations(panel, &user, &fields, &prepared.body).await?;
    let form_for_options = merged_context_form(&fields, &prepared.body, &held);
    options::check_field_options(
        panel.locale,
        Arc::clone(&user),
        Some(raw),
        &form_for_options,
        &prepared.option_checks,
    )
    .await?;
    files.copy().await?;
    let mut written = false;
    let saved = writing::<R, _>(async || {
        let model = R::update(model, input).await?;
        written = true;
        save_joins::<R>(panel, &user, &fields, &model, &prepared.body).await?;
        in_scope::<R>(&user, &model).await
    })
    .await;
    files.finish(is_kept::<R>(&saved, written)).await;
    Ok(Saved { key: saved? })
}

/// Every key a relationship field sends (one for a `select`, each of a `multi_select`'s list) must name a
/// record the user may list in the related resource; otherwise `422` on that field and nothing is written.
pub(crate) async fn check_field_relations<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    fields: &[FieldSpec],
    body: &serde_json::Map<String, Value>,
) -> laravel::Result<()> {
    for field in fields {
        let (Some(relation), Some(value)) = (&field.relation, body.get(&field.schema.name)) else {
            continue;
        };
        let mut keys: Vec<String> = match value {
            Value::Null => continue,
            Value::Array(items) => items.iter().filter(|item| !item.is_null()).map(text).collect(),
            other => vec![text(other)],
        };
        keys.sort();
        keys.dedup();
        if keys.is_empty() {
            continue;
        }
        let found = related_titles(panel, user, relation, keys.clone()).await?;
        if keys.iter().any(|key| !found.contains_key(key)) {
            invalid!(field.schema.name.clone() => Text::ChoiceNotAllowed.get(panel.locale));
        }
    }
    Ok(())
}

/// The key of a record just written, still inside the user's `query(user)`: a write must not move a
/// record out of the user's scope (an owner column changed, say). `403` rolls the write back, when it runs in
/// a transaction (`R::TRANSACTIONAL`).
pub(crate) async fn in_scope<R: Resource>(user: &R::User, model: &R::Model) -> laravel::Result<String> {
    let (_, key) = fields_and_key(model, <R::Model as Model>::META.key.name())?;
    let parsed = parse_key::<<R::Model as Model>::Key>(&key).ok_or_else(forbidden)?;
    if R::query(user).find(parsed).await?.is_none() {
        return Err(forbidden());
    }
    Ok(key)
}

/// Decodes `ReorderRequest` (`{"keys": [...]}`), answering `422` on `keys` when the JSON shape is wrong.
pub(crate) fn parse_reorder_keys(locale: Locale, request: &Request) -> laravel::Result<Vec<String>> {
    let invalid_keys = || ValidationError::Invalid(InvalidInput::new().with("keys", Text::ReorderKeys.get(locale)));
    let raw: Map<String, Value> = request.json().map_err(|_| invalid_keys())?;
    let body: ReorderRequest = serde_json::from_value(Value::Object(raw)).map_err(|_| invalid_keys())?;
    Ok(body.keys)
}

/// Runs `before_reorder` (when configured) and writes 1-based positions `1..=n` in one transaction.
pub(crate) async fn apply_reorder<R: Resource>(
    panel: &Panel<R::User>,
    user: &Arc<R::User>,
    reorder: &ReorderSpec,
    before_reorder: Option<&ErasedBeforeReorder>,
    mut records: Vec<R::Model>,
) -> laravel::Result<()> {
    let setter = Arc::clone(
        reorder
            .setter::<R::Model>()
            .ok_or_else(|| laravel::abort_with(500, "Mismatched reorder column model type."))?,
    );
    let hook = match before_reorder {
        Some(erased) => {
            Some(Arc::clone(erased.as_hook::<R::Model, R::User>().ok_or_else(|| {
                laravel::abort_with(500, "Mismatched before_reorder hook type.")
            })?))
        }
        None => None,
    };
    let ctx = ActionContext {
        user: Arc::clone(user),
        locale: panel.locale,
        timezone: panel.timezone.clone(),
        reason: None,
    };
    transaction::<R::Model, _>(async move || {
        if let Some(hook) = hook {
            hook.run(ctx, &records).await?;
        }
        for (index, record) in records.iter_mut().enumerate() {
            let position =
                u16::try_from(index + 1).map_err(|_| laravel::abort_with(500, "Reorder position overflow."))?;
            setter.set_position(record, position).await?;
        }
        Ok(())
    })
    .await
}

/// Reorders a resource's table records (`POST {path}/_records/{resource}/_reorder`).
pub(crate) async fn reorder_table<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    request: &Request,
) -> laravel::Result<()> {
    let table = R::table(Table::new()).into_spec();
    let reorder = table.reorder.as_ref().ok_or_else(not_found)?;
    if !R::can_view_any(&user) {
        return Err(forbidden());
    }
    let keys = parse_reorder_keys(panel.locale, request)?;
    let records = reorder_access::table_order::<R>(panel.locale, &user, &keys).await?;
    apply_reorder::<R>(panel, &user, reorder, table.before_reorder.as_ref(), records).await
}

/// Deletes one record outside the trash (`404` for one in it): into the trash on a resource with soft
/// deletes.
pub(crate) async fn destroy<R: Resource>(user: &R::User, raw: &str) -> laravel::Result<()> {
    let key = parse_key::<<R::Model as Model>::Key>(raw).ok_or_else(not_found)?;
    let model = trash::live::<R>(user).find(key).await?.ok_or_else(not_found)?;
    if !R::can_delete(user, &model) {
        return Err(forbidden());
    }
    let gone = trash::delete::<R>(model).await?;
    trash::forget::<R>(&Vec::from_iter(gone)).await;
    Ok(())
}

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, key)): Params<(String, String)>,
) -> laravel::Result<Json<Record>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    Ok(Json(resource.record(&panel, &user, &key).await?))
}

pub(crate) async fn create<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(slug): Params<String>,
    mut request: Request,
) -> laravel::Result<Created<Saved>> {
    let user = Arc::new(current_user(&auth).await?);
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let user_id = super::auth::auth_id_text(&*user)?;
    Ok(Created(resource.store(&panel, user, &user_id, &mut request).await?))
}

pub(crate) async fn edit<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, key)): Params<(String, String)>,
    mut request: Request,
) -> laravel::Result<Response> {
    let user = Arc::new(current_user(&auth).await?);
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let user_id = super::auth::auth_id_text(&*user)?;
    conflict::into_json_response(resource.update(&panel, user, &user_id, &key, &mut request).await)
}

pub(crate) async fn delete<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, key)): Params<(String, String)>,
) -> laravel::Result<StatusCode> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    resource.destroy(&user, &key).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn reorder<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(slug): Params<String>,
    request: Request,
) -> laravel::Result<StatusCode> {
    let user = Arc::new(current_user(&auth).await?);
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    resource.reorder(&panel, user, &request).await?;
    Ok(StatusCode::NO_CONTENT)
}
