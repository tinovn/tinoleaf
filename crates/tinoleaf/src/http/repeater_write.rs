//! Server-side validation and normalization of `Repeater` field payloads (`schema/v1/http-contract.md` §4).
//!
//! Runs recursively up to two nesting levels inside `prepare_write`:
//! 1. Shape checking (array of objects or null, unknown keys dropped, strict sub-field JSON types).
//! 2. Item count bounds (`min_items`, `max_items` defaulting to 200, `required` ≥ 1).
//! 3. `item_key` matching against stored items at the same level & parent (duplicates `422`, create strips keys).
//! 4. Server-owned `lock_field` (stored value on existing items, `false` on new items, client values ignored).
//! 5. Locked-item deletion protection (including parents containing locked child items).
//! 6. Per-item `visible_when` (topological, hidden = null, dropped) and `disabled_when` (old value / default).
//! 7. Visible sub-field validation (`required`, `max_length`, static options, `min`/`max`, `date`/`datetime`, child repeater).

mod fields;

use std::collections::{HashMap, HashSet};

use laravel::validation::InvalidInput;
use serde_json::{Map, Value};

use super::options::{PendingOptionCheck, extract_option_values};
use super::records::normalize_state_value;
use super::support::text;
use crate::field::{FieldSpec, evaluate_field_states};
use crate::i18n;
use crate::schema::{FieldKind, Locale};
use fields::validate_sub_field;

/// Hard ceiling for items in one repeater level when `max_items` is omitted.
pub(crate) const MAX_REPEATER_ITEMS: usize = 200;

/// Normalizes and validates one repeater field value, recording dotted-path errors into `errors`
/// and collecting visible, unlocked `options_using` sub-fields into `option_checks`.
#[allow(clippy::too_many_arguments)]
pub(crate) fn normalize_repeater(
    locale: Locale,
    path: &str,
    field: &FieldSpec,
    submitted: &Value,
    stored: Option<&Value>,
    parent_indices: &[usize],
    errors: &mut InvalidInput,
    option_checks: &mut Vec<PendingOptionCheck>,
) -> Value {
    let FieldKind::Repeater(rep) = &field.schema.kind else {
        return Value::Array(Vec::new());
    };

    let items: &[Value] = match submitted {
        Value::Null => &[],
        Value::Array(items) => items.as_slice(),
        _ => {
            errors.add(path.to_owned(), i18n::repeater::not_array(locale));
            return Value::Array(Vec::new());
        }
    };

    let max = usize::from(rep.max_items.unwrap_or(MAX_REPEATER_ITEMS as u16));
    if items.len() > max {
        errors.add(path.to_owned(), i18n::repeater::too_many(locale, max));
        return Value::Array(Vec::new());
    }
    if let Some(min) = rep.min_items
        && items.len() < usize::from(min)
    {
        errors.add(path.to_owned(), i18n::repeater::too_few(locale, min));
    } else if field.schema.required && items.is_empty() {
        errors.add(path.to_owned(), i18n::repeater::required(locale));
    }

    let stored_items: &[Value] = stored.and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[]);
    let mut stored_by_key: HashMap<&str, &Map<String, Value>> = HashMap::new();
    if stored.is_some()
        && let Some(key_name) = rep.item_key.as_deref()
    {
        for item in stored_items {
            if let Some(obj) = item.as_object()
                && let Some(k) = obj.get(key_name).and_then(Value::as_str)
                && !k.is_empty()
            {
                stored_by_key.insert(k, obj);
            }
        }
    }

    let mut seen_keys: HashSet<String> = HashSet::new();
    let mut matched_keys: HashSet<String> = HashSet::new();
    let mut out_items: Vec<Value> = Vec::with_capacity(items.len());

    for (index, raw_item) in items.iter().enumerate() {
        let item_path = format!("{path}.{index}");
        let Some(submitted_obj) = raw_item.as_object() else {
            errors.add(item_path, i18n::repeater::item_not_object(locale));
            continue;
        };

        let (effective_key, matched_stored) = resolve_item_key(
            locale,
            &item_path,
            rep.item_key.as_deref(),
            submitted_obj,
            stored.is_some(),
            &stored_by_key,
            &mut seen_keys,
            &mut matched_keys,
            errors,
        );

        let effective_locked = rep.lock_field.as_deref().map(|lock_name| {
            matched_stored
                .and_then(|s| s.get(lock_name))
                .and_then(Value::as_bool)
                .unwrap_or(false)
        });

        let mut state = build_item_state(
            &field.repeater_fields,
            rep.item_key.as_deref(),
            effective_key.as_deref(),
            rep.lock_field.as_deref(),
            effective_locked,
            submitted_obj,
            matched_stored,
        );
        let eval = evaluate_field_states(&field.repeater_fields, &mut state);

        let mut out_item = Map::new();
        if let (Some(key_name), Some(key)) = (rep.item_key.as_deref(), effective_key) {
            out_item.insert(key_name.to_owned(), Value::String(key));
        }
        if let (Some(lock_name), Some(locked)) = (rep.lock_field.as_deref(), effective_locked) {
            out_item.insert(lock_name.to_owned(), Value::Bool(locked));
        }

        let mut item_index = Vec::with_capacity(parent_indices.len() + 1);
        item_index.extend_from_slice(parent_indices);
        item_index.push(index);

        for (sub_idx, sub) in field.repeater_fields.iter().enumerate() {
            let sub_name = &sub.schema.name;
            let sub_path = format!("{item_path}.{sub_name}");

            if eval.hidden[sub_idx] {
                if matches!(sub.schema.kind, FieldKind::Repeater(_))
                    && let Some(stored_child) = matched_stored.and_then(|s| s.get(sub_name))
                {
                    check_no_locked_removed(locale, &sub_path, sub, stored_child, &HashSet::new(), errors);
                }
                continue;
            }

            if eval.locked[sub_idx] {
                if let Some(stored_obj) = matched_stored {
                    if let Some(stored_val) = stored_obj.get(sub_name) {
                        out_item.insert(sub_name.clone(), stored_val.clone());
                    }
                } else if let Some(default_val) = &sub.schema.default {
                    out_item.insert(sub_name.clone(), default_val.clone());
                }
                continue;
            }

            if matches!(sub.schema.kind, FieldKind::Repeater(_)) {
                let raw_child = submitted_obj.get(sub_name).unwrap_or(&Value::Null);
                let stored_child = matched_stored.and_then(|s| s.get(sub_name));
                let norm_child = normalize_repeater(
                    locale,
                    &sub_path,
                    sub,
                    raw_child,
                    stored_child,
                    &item_index,
                    errors,
                    option_checks,
                );
                out_item.insert(sub_name.clone(), norm_child);
            } else {
                validate_sub_field(
                    locale,
                    &sub_path,
                    sub,
                    submitted_obj.get(sub_name),
                    &mut out_item,
                    errors,
                );
            }
        }

        for (sub_idx, sub) in field.repeater_fields.iter().enumerate() {
            if eval.hidden[sub_idx] || eval.locked[sub_idx] {
                continue;
            }
            let Some(provider) = &sub.options_provider else {
                continue;
            };
            let Some(value) = out_item.get(&sub.schema.name) else {
                continue;
            };
            let values = extract_option_values(sub, value);
            if !values.is_empty() {
                option_checks.push(PendingOptionCheck {
                    path: format!("{item_path}.{}", sub.schema.name),
                    provider: provider.clone(),
                    values,
                    item: Some(out_item.clone()),
                    item_index: item_index.clone(),
                });
            }
        }

        out_items.push(Value::Object(out_item));
    }

    if let Some(stored_val) = stored {
        check_no_locked_removed(locale, path, field, stored_val, &matched_keys, errors);
    }

    Value::Array(out_items)
}

#[allow(clippy::too_many_arguments)]
fn resolve_item_key<'a>(
    locale: Locale,
    item_path: &str,
    item_key: Option<&str>,
    submitted_obj: &Map<String, Value>,
    is_update: bool,
    stored_by_key: &HashMap<&str, &'a Map<String, Value>>,
    seen_keys: &mut HashSet<String>,
    matched_keys: &mut HashSet<String>,
    errors: &mut InvalidInput,
) -> (Option<String>, Option<&'a Map<String, Value>>) {
    let Some(key_name) = item_key else {
        return (None, None);
    };
    let Some(raw_key) = submitted_obj.get(key_name) else {
        return (None, None);
    };
    match raw_key {
        Value::Null => (None, None),
        Value::String(k) if k.is_empty() => (None, None),
        Value::String(k) => {
            if !seen_keys.insert(k.clone()) {
                errors.add(item_path.to_owned(), i18n::repeater::duplicate_key(locale));
                return (None, None);
            }
            if !is_update {
                return (None, None);
            }
            if let Some(&stored_obj) = stored_by_key.get(k.as_str()) {
                matched_keys.insert(k.clone());
                (Some(k.clone()), Some(stored_obj))
            } else {
                (None, None)
            }
        }
        _ => {
            errors.add(format!("{item_path}.{key_name}"), i18n::repeater::expect_string(locale));
            (None, None)
        }
    }
}

fn build_item_state(
    sub_fields: &[FieldSpec],
    item_key: Option<&str>,
    effective_key: Option<&str>,
    lock_field: Option<&str>,
    effective_locked: Option<bool>,
    submitted_obj: &Map<String, Value>,
    matched_stored: Option<&Map<String, Value>>,
) -> Map<String, Value> {
    let mut state = Map::with_capacity(sub_fields.len() + 2);
    if let Some(key_name) = item_key {
        state.insert(
            key_name.to_owned(),
            effective_key.map_or(Value::Null, |k| Value::String(k.to_owned())),
        );
    }
    if let Some(lock_name) = lock_field {
        state.insert(lock_name.to_owned(), Value::Bool(effective_locked.unwrap_or(false)));
    }
    for sub in sub_fields {
        let name = &sub.schema.name;
        let base = match matched_stored {
            Some(stored) => normalize_state_value(sub, stored.get(name).cloned().unwrap_or(Value::Null)),
            None => sub.schema.default.clone().unwrap_or(Value::Null),
        };
        state.insert(name.clone(), base);
    }
    for sub in sub_fields {
        if sub.schema.disabled {
            continue;
        }
        let name = &sub.schema.name;
        if let Some(val) = submitted_obj.get(name) {
            state.insert(name.clone(), normalize_state_value(sub, val.clone()));
        }
    }
    state
}

/// Checks that every locked stored item (directly locked or containing a locked nested item)
/// still appears in `matched_keys` at this repeater level.
fn check_no_locked_removed(
    locale: Locale,
    path: &str,
    field: &FieldSpec,
    stored: &Value,
    matched_keys: &HashSet<String>,
    errors: &mut InvalidInput,
) {
    let FieldKind::Repeater(rep) = &field.schema.kind else {
        return;
    };
    let Some(stored_items) = stored.as_array() else {
        return;
    };
    for (idx, stored_val) in stored_items.iter().enumerate() {
        let Some(stored_obj) = stored_val.as_object() else {
            continue;
        };
        if !is_item_locked(stored_obj, field) {
            continue;
        }
        let stored_key = rep
            .item_key
            .as_deref()
            .and_then(|k| stored_obj.get(k))
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty());
        if stored_key.is_none_or(|k| !matched_keys.contains(k)) {
            let label = rep
                .item_label
                .as_deref()
                .and_then(|lf| stored_obj.get(lf))
                .map(text)
                .filter(|s| !s.trim().is_empty())
                .or_else(|| stored_key.map(str::to_owned))
                .unwrap_or_else(|| format!("#{}", idx + 1));
            errors.add(path.to_owned(), i18n::repeater::locked_remove(locale, &label));
        }
    }
}

fn is_item_locked(item: &Map<String, Value>, field: &FieldSpec) -> bool {
    let FieldKind::Repeater(rep) = &field.schema.kind else {
        return false;
    };
    if let Some(lock_name) = rep.lock_field.as_deref()
        && item.get(lock_name).and_then(Value::as_bool) == Some(true)
    {
        return true;
    }
    for sub in &field.repeater_fields {
        if matches!(sub.schema.kind, FieldKind::Repeater(_))
            && let Some(Value::Array(children)) = item.get(&sub.schema.name)
            && children
                .iter()
                .filter_map(Value::as_object)
                .any(|child| is_item_locked(child, sub))
        {
            return true;
        }
    }
    false
}
