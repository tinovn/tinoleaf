//! Security-filtered `409 RecordConflictError` builders (`schema/v1` 1.19).
//!
//! Enforces hard rules on conflict payloads:
//! - `!R::can_view(user, model)` strips `current_data`, `current_labels`, `current_multi_labels`, and
//!   `changed_fields` (except `PATCH /_cell`, which returns only the single projected table cell).
//! - Fields hidden by `visible_when` on the server's current state are removed from all conflict maps.
//! - Credential fields (`sensitive_fields::Reason::Credential`) are removed from all conflict maps.
//! - Relationship targets outside `TargetResource::query(user)` are filtered out (`belongs_to` foreign
//!   keys outside scope are masked to `null` without a label and flagged in `changed_fields`).

use std::any::TypeId;
use std::collections::{BTreeMap, HashMap, HashSet};

use laravel::model::Model;
use serde_json::{Map, Value};

use super::conflict::{current_field_digests, lookup_snapshot};
use super::records::{joined_titles, normalize_state_value};
use super::support::{fields_and_key, related_titles, text};
use crate::column::ColumnSpec;
use crate::commands::sensitive_fields::{self, Reason};
use crate::field::{FieldSpec, evaluate_field_states, format_json_for_read};
use crate::form::{Form, FormSpec};
use crate::i18n::Text;
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{FieldKind, RecordConflictError};

const MAX_CHANGED_FIELDS: usize = 128;

/// Builds `409 RecordConflictError` for `PATCH /_records/{resource}/{key}` and `has_many` `_relations`.
pub(crate) async fn build_form_conflict_error<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    model: &R::Model,
    form: &FormSpec,
    current_version: String,
    expected_version: &str,
    submitted_body: &Map<String, Value>,
) -> laravel::Result<RecordConflictError> {
    let message = Text::RecordConflict.get(panel.locale).to_owned();
    if !R::can_view(user, model) {
        return Ok(RecordConflictError {
            message,
            current_version,
            current_data: Map::new(),
            current_labels: BTreeMap::new(),
            current_multi_labels: BTreeMap::new(),
            changed_fields: Vec::new(),
        });
    }

    let clean = model.__without_relations();
    let (model_fields, record_key) = fields_and_key(&clean, <R::Model as Model>::META.key.name())?;
    let is_user_model = TypeId::of::<R::Model>() == TypeId::of::<R::User>();

    let mut current_data = Map::new();
    let mut current_labels = BTreeMap::new();
    let mut current_multi_labels = BTreeMap::new();
    let mut raw_joins: HashMap<String, Vec<String>> = HashMap::new();
    let mut out_of_scope_fk: HashSet<String> = HashSet::new();

    for field in &form.fields {
        let name = field.schema.name.as_str();
        if let Some(join) = &field.join
            && let Some(table) = join.table::<R::Model>()
        {
            let mut all_keys = table.keys(model).await?;
            all_keys.sort();
            all_keys.dedup();
            raw_joins.insert(name.to_owned(), all_keys);
        }
        if let Some(titles) = joined_titles::<R>(panel, user, field, model).await? {
            let keys = titles.iter().map(|(k, _)| Value::String(k.clone())).collect();
            current_data.insert(name.to_owned(), Value::Array(keys));
            let labels: BTreeMap<String, String> = titles.into_iter().filter_map(|(k, t)| Some((k, t?))).collect();
            if !labels.is_empty() {
                current_multi_labels.insert(name.to_owned(), labels);
            }
            continue;
        }

        let mut value = model_fields.get(name).cloned().unwrap_or(Value::Null);
        if matches!(field.schema.kind, FieldKind::Select { .. }) && !value.is_null() {
            value = Value::String(text(&value));
        }
        if let Some(storage) = field.json_storage {
            value = format_json_for_read(storage, value);
        }

        if let (Some(relation), Value::Array(items)) = (&field.relation, &value) {
            let raw_keys: Vec<String> = items.iter().filter(|item| !item.is_null()).map(text).collect();
            let found = if raw_keys.is_empty() {
                HashMap::new()
            } else {
                related_titles(panel, user, relation, raw_keys.clone()).await?
            };
            let mut scoped_keys = Vec::new();
            let mut titles = BTreeMap::new();
            for key in raw_keys {
                if let Some(title) = found.get(&key) {
                    scoped_keys.push(Value::String(key.clone()));
                    if !title.is_null() {
                        titles.insert(key, text(title));
                    }
                }
            }
            value = Value::Array(scoped_keys);
            if !titles.is_empty() {
                current_multi_labels.insert(name.to_owned(), titles);
            }
        } else if let (Some(relation), Value::String(related)) = (&field.relation, &value) {
            let title = related_titles(panel, user, relation, vec![related.clone()])
                .await?
                .remove(related);
            if let Some(title) = title {
                if !title.is_null() {
                    current_labels.insert(name.to_owned(), text(&title));
                }
            } else {
                // Out of `TargetResource::query(user)`: mask foreign key to null and never leak the hidden ID.
                value = Value::Null;
                out_of_scope_fk.insert(name.to_owned());
            }
        }
        current_data.insert(name.to_owned(), value);
    }

    // Evaluate `visible_when` on the REAL unmasked server state (`model_fields` + full `raw_joins`),
    // never on `current_data` where out-of-scope foreign keys were masked to `null` or join keys filtered.
    let mut hidden_names: HashSet<String> = HashSet::new();
    if form.fields.iter().any(|f| f.schema.visible_when.is_some()) {
        let mut state = real_server_condition_state(&form.fields, &model_fields, &raw_joins);
        let eval = evaluate_field_states(&form.fields, &mut state);
        for (idx, field) in form.fields.iter().enumerate() {
            if eval.hidden[idx] {
                hidden_names.insert(field.schema.name.clone());
            }
        }
    }

    let mut blocked_names = hidden_names;
    for field in &form.fields {
        let name = field.schema.name.as_str();
        if sensitive_fields::reason(name, false, false, is_user_model) == Some(Reason::Credential) {
            blocked_names.insert(name.to_owned());
        }
    }
    for name in &blocked_names {
        current_data.remove(name);
        current_labels.remove(name);
        current_multi_labels.remove(name);
        out_of_scope_fk.remove(name);
    }

    let prev_snapshot = lookup_snapshot(&panel.id, R::SLUG, &record_key, expected_version);
    let now_digests = current_field_digests(&form.fields, &model_fields, &raw_joins);
    let mut changed_fields = Vec::new();
    for field in &form.fields {
        if changed_fields.len() >= MAX_CHANGED_FIELDS {
            break;
        }
        let name = field.schema.name.as_str();
        if blocked_names.contains(name) {
            continue;
        }
        let changed = match &prev_snapshot {
            Some(prev) => prev.get(name) != now_digests.get(name),
            None => {
                out_of_scope_fk.contains(name)
                    || submitted_body.get(name).is_some_and(|sub| {
                        let norm_sub = normalize_state_value(field, sub.clone());
                        let cur = current_data.get(name).cloned().unwrap_or(Value::Null);
                        norm_sub != cur
                    })
            }
        };
        if changed {
            changed_fields.push(name.to_owned());
        }
    }

    Ok(RecordConflictError {
        message,
        current_version,
        current_data,
        current_labels,
        current_multi_labels,
        changed_fields,
    })
}

fn real_server_condition_state(
    fields: &[FieldSpec],
    model_fields: &Map<String, Value>,
    raw_joins: &HashMap<String, Vec<String>>,
) -> Map<String, Value> {
    let mut state = Map::with_capacity(fields.len());
    for field in fields {
        let name = field.schema.name.as_str();
        let real_val = if let Some(all_joined) = raw_joins.get(name) {
            Value::Array(all_joined.iter().cloned().map(Value::String).collect())
        } else {
            let mut v = model_fields.get(name).cloned().unwrap_or(Value::Null);
            if matches!(field.schema.kind, FieldKind::Select { .. }) && !v.is_null() {
                v = Value::String(text(&v));
            }
            if let Some(storage) = field.json_storage {
                v = format_json_for_read(storage, v);
            }
            v
        };
        state.insert(name.to_owned(), normalize_state_value(field, real_val));
    }
    state
}

/// Builds `409 RecordConflictError` for `PATCH /_records/{resource}/{key}/_cell`: projects ONLY the target
/// editable table column (never other form fields).
pub(crate) async fn build_cell_conflict_error<R: Resource>(
    panel: &Panel<R::User>,
    model: &R::Model,
    col_spec: &ColumnSpec,
    form: &FormSpec,
    field_idx: usize,
    current_version: String,
) -> laravel::Result<RecordConflictError> {
    let message = Text::RecordConflict.get(panel.locale).to_owned();
    let clean = model.__without_relations();
    let (fields, _) = fields_and_key(&clean, <R::Model as Model>::META.key.name())?;
    let col_name = col_spec.schema.name.as_str();
    let is_user_model = TypeId::of::<R::Model>() == TypeId::of::<R::User>();

    let is_hidden = if form.fields.iter().any(|f| f.schema.visible_when.is_some()) {
        let mut raw_joins: HashMap<String, Vec<String>> = HashMap::new();
        for f in &form.fields {
            if let Some(join) = &f.join
                && let Some(table) = join.table::<R::Model>()
            {
                let mut keys = table.keys(model).await?;
                keys.sort();
                keys.dedup();
                raw_joins.insert(f.schema.name.clone(), keys);
            }
        }
        let mut state = real_server_condition_state(&form.fields, &fields, &raw_joins);
        evaluate_field_states(&form.fields, &mut state).hidden[field_idx]
    } else {
        false
    };

    if is_hidden || sensitive_fields::reason(col_spec.source, false, false, is_user_model) == Some(Reason::Credential) {
        return Ok(RecordConflictError {
            message,
            current_version,
            current_data: Map::new(),
            current_labels: BTreeMap::new(),
            current_multi_labels: BTreeMap::new(),
            changed_fields: Vec::new(),
        });
    }

    let cell_value = fields.get(col_spec.source).cloned().unwrap_or(Value::Null);
    let mut current_data = Map::with_capacity(1);
    current_data.insert(col_name.to_owned(), cell_value);
    Ok(RecordConflictError {
        message,
        current_version,
        current_data,
        current_labels: BTreeMap::new(),
        current_multi_labels: BTreeMap::new(),
        changed_fields: vec![col_name.to_owned()],
    })
}

/// Builds `409 RecordConflictError` for single-record `POST /_action/{resource}/{action}`: omits all data
/// fields when `!R::can_view(user, model)`.
pub(crate) async fn build_action_conflict_error<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    model: &R::Model,
    current_version: String,
    expected_version: &str,
) -> laravel::Result<RecordConflictError> {
    let form = R::form(Form::new()).into_spec();
    let empty_submitted = Map::new();
    build_form_conflict_error::<R>(
        panel,
        user,
        model,
        &form,
        current_version,
        expected_version,
        &empty_submitted,
    )
    .await
}
