//! Inline cell editing (`schema/v1` 1.15, `schema/v1/http-contract.md` §4):
//! - Computes `RowCan.editable_columns` per row on resource list `_rows/{resource}`.
//! - Handles `PATCH {path}/_records/{resource}/{key}/_cell` under strict security ordering (`401` → `403`
//!   panel → `404` resource → `403` `can_view_any` → `404` live `query(user)` → `403` `can_update` before
//!   reading JSON → `400`/`422` body & condition & validation checks → single-field transaction + `in_scope`
//!   rollback → `200 Saved`).

use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{Request, Response};
use laravel::model::Model;
use laravel::routing::Params;
use laravel::validation::{InvalidInput, ValidationError};
use serde_json::{Map, Number, Value};

use super::records::normalize_state_value;
use super::support::{current_user, fields_and_key, forbidden, locked, not_found, parse_key, writing};
use super::{conflict, trash};
use crate::column::ColumnSpec;
use crate::field::{FieldSpec, evaluate_field_states};
use crate::form::{Form, FormSpec};
use crate::i18n::{self, Text};
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{EditableCellKind, EditableCellSpec, FieldKind, Locale, Saved};
use crate::table::Table;
use crate::validation_text::validation_message;

const MAX_SAFE_MONEY: i64 = 9_007_199_254_740_991;

/// Returns the column names that may be edited inline on one resource list row.
///
/// Empty when `!can_update`, `trashed`, or every `.editable()` column is hidden or locked by
/// `visible_when` / `disabled_when` on the record's current state.
pub(crate) fn editable_columns_for_row(
    columns: &[ColumnSpec],
    form: &FormSpec,
    fields: &Map<String, Value>,
    can_update: bool,
    trashed: bool,
) -> Vec<String> {
    if !can_update || trashed || !columns.iter().any(|c| c.editable) {
        return Vec::new();
    }
    let eval = evaluate_stored_fields(&form.fields, fields);
    let mut out = Vec::new();
    for column in columns {
        if !column.editable || column.relation.is_some() || column.url.is_some() {
            continue;
        }
        let Some((idx, field)) = form
            .fields
            .iter()
            .enumerate()
            .find(|(_, f)| f.schema.name == column.schema.name)
        else {
            continue;
        };
        if field.schema.disabled {
            continue;
        }
        if let Some(eval) = &eval
            && (eval.hidden[idx] || eval.locked[idx])
        {
            continue;
        }
        out.push(column.schema.name.clone());
    }
    out
}

/// `PATCH {path}/_records/{resource}/{key}/_cell`.
pub(crate) async fn edit<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, key)): Params<(String, String)>,
    mut request: Request,
) -> laravel::Result<Response> {
    let user = Arc::new(current_user(&auth).await?);
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    conflict::into_json_response(resource.update_cell(&panel, user, &key, &mut request).await)
}

pub(crate) async fn update_cell<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    raw_key: &str,
    request: &mut Request,
) -> laravel::Result<Saved> {
    if !R::can_view_any(&user) {
        return Err(forbidden());
    }
    let parsed_key = parse_key::<<R::Model as Model>::Key>(raw_key).ok_or_else(not_found)?;

    let saved_key = writing::<R, _>(async || {
        let query = trash::live::<R>(&user);
        let query = if R::CONFLICT_CHECK { locked::<R>(query) } else { query };
        let model = query.find(parsed_key).await?.ok_or_else(not_found)?;
        // Authorize BEFORE reading or validating the JSON body: 403 always wins over 400, 409, and 422.
        if !R::can_update(&user, &model) {
            return Err(forbidden());
        }

        let locale = panel.locale;
        let raw_json: Value = request
            .json()
            .map_err(|_| laravel::abort_with(400, "Invalid JSON payload."))?;
        let Value::Object(mut raw_obj) = raw_json else {
            return Err(laravel::abort_with(400, "Invalid JSON payload."));
        };
        for key in raw_obj.keys() {
            if key != "column" && key != "value" && key != "expected_version" {
                return Err(invalid_single("column", Text::CellRequestInvalid.get(locale)));
            }
        }

        let mut table = R::table(Table::new()).into_spec();
        let form = R::form(Form::new()).into_spec();
        table.resolve_editable_columns(&form);

        let Some(requested_col) = raw_obj.get("column").and_then(Value::as_str) else {
            return Err(invalid_single("column", Text::CellColumnNotEditable.get(locale)));
        };
        let Some(col_spec) = table
            .columns
            .iter()
            .find(|c| c.editable && c.relation.is_none() && c.url.is_none() && c.schema.name == requested_col)
        else {
            return Err(invalid_single("column", Text::CellColumnNotEditable.get(locale)));
        };
        // Always take the field name from the server's column declaration, never the client string.
        let col_name: &'static str = col_spec.source;
        let Some(editable_spec) = col_spec.schema.editable() else {
            return Err(invalid_single("column", Text::CellColumnNotEditable.get(locale)));
        };
        let Some((field_idx, field)) = form.fields.iter().enumerate().find(|(_, f)| f.schema.name == col_name) else {
            return Err(invalid_single("column", Text::CellColumnNotEditable.get(locale)));
        };
        if field.schema.disabled || field.relation.is_some() || field.join.is_some() {
            return Err(invalid_single(col_name, Text::CellFieldLocked.get(locale)));
        }

        let expected_version = conflict::extract_expected_version(locale, &mut raw_obj, "expected_version")?;
        if R::CONFLICT_CHECK
            && let Some(expected) = expected_version
        {
            let current_version = conflict::compute_record_version::<R>(&panel.id, &model).await?;
            if !conflict::versions_match(&expected, &current_version) {
                let err = conflict::build_cell_conflict_error::<R>(
                    panel,
                    &model,
                    col_spec,
                    &form,
                    field_idx,
                    current_version,
                )
                .await?;
                return Err(conflict::abort_conflict(err));
            }
        }

        let Some(raw_val) = raw_obj.get("value") else {
            return Err(invalid_single(col_name, Text::CellRequestInvalid.get(locale)));
        };
        if matches!(raw_val, Value::Array(_) | Value::Object(_)) {
            return Err(invalid_single(col_name, Text::CellRequestInvalid.get(locale)));
        }

        let (held, _) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
        if let Some(eval) = evaluate_stored_fields(&form.fields, &held)
            && (eval.hidden[field_idx] || eval.locked[field_idx])
        {
            return Err(invalid_single(col_name, Text::CellFieldLocked.get(locale)));
        }

        let normalized = validate_cell_scalar(
            locale,
            col_name,
            &field.schema.label,
            editable_spec,
            &field.schema.kind,
            raw_val,
        )?;

        let col_key = col_name.to_owned();
        let val_for_input = normalized;
        request.transform_input(move |input| {
            input.clear();
            input.insert(col_key.clone(), val_for_input.clone());
        });
        let input: R::UpdateInput = request.validate().await?;

        // Single-column update inside the same transaction (when `R::TRANSACTIONAL`): never runs `save_joins` or
        // upload synchronization, and rolls back with `403` if the updated record leaves `trash::live::<R>(&user)`.
        let updated = R::update(model, input).await?;
        let (_, key) = fields_and_key(&updated, <R::Model as Model>::META.key.name())?;
        let check_key = parse_key::<<R::Model as Model>::Key>(&key).ok_or_else(forbidden)?;
        if trash::live::<R>(&user).find(check_key).await?.is_none() {
            return Err(forbidden());
        }
        Ok(key)
    })
    .await?;

    Ok(Saved { key: saved_key })
}

fn evaluate_stored_fields(fields: &[FieldSpec], stored: &Map<String, Value>) -> Option<crate::field::EvaluatedFields> {
    if !fields
        .iter()
        .any(|f| f.schema.visible_when.is_some() || f.schema.disabled_when.is_some())
    {
        return None;
    }
    let mut state = Map::with_capacity(fields.len());
    for field in fields {
        let name = &field.schema.name;
        let base = normalize_state_value(field, stored.get(name).cloned().unwrap_or(Value::Null));
        state.insert(name.clone(), base);
    }
    Some(evaluate_field_states(fields, &mut state))
}

fn invalid_single(field: &str, message: impl Into<String>) -> laravel::Error {
    ValidationError::Invalid(InvalidInput::new().with(field, message.into())).into()
}

fn required_error(locale: Locale, col_name: &str, label: &str) -> laravel::Error {
    let en = format!("The {col_name} field is required.");
    invalid_single(col_name, validation_message(locale, Some(label), &en))
}

fn validate_cell_scalar(
    locale: Locale,
    col_name: &str,
    label: &str,
    spec: &EditableCellSpec,
    field_kind: &FieldKind,
    raw: &Value,
) -> laravel::Result<Value> {
    match spec.kind {
        EditableCellKind::Text => match raw {
            Value::Null => {
                if spec.required {
                    return Err(required_error(locale, col_name, label));
                }
                Ok(Value::Null)
            }
            Value::String(s) => {
                let trimmed = s.trim();
                if trimmed.is_empty() {
                    if spec.required {
                        return Err(required_error(locale, col_name, label));
                    }
                    return Ok(Value::Null);
                }
                let effective = if let FieldKind::Text {
                    vn_format: Some(fmt),
                    phone_e164,
                    ..
                } = field_kind
                {
                    crate::vn_rules::normalize_vn_text(*fmt, *phone_e164, trimmed)
                        .map_err(|_| invalid_single(col_name, crate::vn_rules::vn_error_message(locale, *fmt, label)))?
                } else {
                    trimmed.to_owned()
                };
                if let Some(max_len) = spec.max_length
                    && effective.chars().count() > max_len as usize
                {
                    return Err(invalid_single(col_name, i18n::repeater::max_length(locale, max_len)));
                }
                Ok(Value::String(effective))
            }
            _ => Err(invalid_single(col_name, i18n::repeater::expect_string(locale))),
        },
        EditableCellKind::Toggle => match raw {
            Value::Bool(on) => Ok(Value::Bool(*on)),
            _ => Err(invalid_single(col_name, i18n::repeater::expect_bool(locale))),
        },
        EditableCellKind::Select => match raw {
            Value::Null => {
                if spec.required {
                    return Err(required_error(locale, col_name, label));
                }
                Ok(Value::Null)
            }
            Value::String(s) if s.is_empty() => {
                if spec.required {
                    return Err(required_error(locale, col_name, label));
                }
                Ok(Value::Null)
            }
            Value::String(s) => {
                let allowed = spec
                    .options
                    .as_ref()
                    .is_some_and(|opts| opts.iter().any(|opt| opt.value == *s));
                if !allowed {
                    return Err(invalid_single(col_name, Text::ChoiceNotAllowed.get(locale)));
                }
                Ok(Value::String(s.clone()))
            }
            _ => Err(invalid_single(col_name, Text::ChoiceNotAllowed.get(locale))),
        },
        EditableCellKind::Money => match raw {
            Value::Null => {
                if spec.required {
                    return Err(required_error(locale, col_name, label));
                }
                Ok(Value::Null)
            }
            Value::String(s) if s.trim().is_empty() => {
                if spec.required {
                    return Err(required_error(locale, col_name, label));
                }
                Ok(Value::Null)
            }
            Value::Number(num) => {
                let Some(val) = number_as_exact_i64(num) else {
                    return Err(invalid_single(col_name, i18n::repeater::expect_integer(locale)));
                };
                if !(-MAX_SAFE_MONEY..=MAX_SAFE_MONEY).contains(&val) {
                    return Err(invalid_single(col_name, i18n::repeater::expect_integer(locale)));
                }
                check_numeric_bounds(locale, col_name, val as f64, spec)?;
                Ok(Value::Number(Number::from(val)))
            }
            _ => Err(invalid_single(col_name, i18n::repeater::expect_integer(locale))),
        },
        EditableCellKind::Number => match raw {
            Value::Null => {
                if spec.required {
                    return Err(required_error(locale, col_name, label));
                }
                Ok(Value::Null)
            }
            Value::String(s) if s.trim().is_empty() => {
                if spec.required {
                    return Err(required_error(locale, col_name, label));
                }
                Ok(Value::Null)
            }
            Value::Number(num) => {
                let Some(val) = num.as_f64().filter(|v| v.is_finite()) else {
                    return Err(invalid_single(col_name, i18n::repeater::expect_number(locale)));
                };
                check_numeric_bounds(locale, col_name, val, spec)?;
                Ok(Value::Number(num.clone()))
            }
            _ => Err(invalid_single(col_name, i18n::repeater::expect_number(locale))),
        },
    }
}

fn number_as_exact_i64(num: &Number) -> Option<i64> {
    if let Some(i) = num.as_i64() {
        return Some(i);
    }
    if let Some(u) = num.as_u64() {
        return i64::try_from(u).ok();
    }
    None
}

fn check_numeric_bounds(locale: Locale, col_name: &str, val: f64, spec: &EditableCellSpec) -> laravel::Result<()> {
    if let Some(min_num) = &spec.min
        && let Some(min_val) = min_num.as_f64()
        && val < min_val
    {
        return Err(invalid_single(
            col_name,
            i18n::repeater::min_value(locale, &min_num.to_string()),
        ));
    }
    if let Some(max_num) = &spec.max
        && let Some(max_val) = max_num.as_f64()
        && val > max_val
    {
        return Err(invalid_single(
            col_name,
            i18n::repeater::max_value(locale, &max_num.to_string()),
        ));
    }
    Ok(())
}
