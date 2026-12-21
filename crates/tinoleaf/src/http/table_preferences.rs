//! `GET|PUT|DELETE {path}/_table-preferences/{table_key}` (`schema/v1/http-contract.md` §4).
//!
//! Strictly isolated per `(panel_id, user_id, table_key)` using the signed-in session's auth id.
//! Order of checks:
//! 1. `401` guest / `403` panel access (`PanelAccess` middleware)
//! 2. `404` when `panel.table_preferences` is off
//! 3. `404` when `{table_key}` does not exist or its table is not `customizable`
//! 4. `403` when the user lacks `can_view_any` (and `custom_page.can_access` for `page--{page}--{block}`)
//! 5. `PUT` only: rate limit (`429`, 30 req/min/user), body size ≤ 16 KB, strict JSON validation (`422`)

use std::collections::HashSet;
use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{Json, Request, StatusCode};
use laravel::rate_limit::{self, Limit};
use laravel::routing::Params;
use laravel::time::ToSpan;
use laravel::validation::{InvalidInput, ValidationError, invalid};
use serde_json::{Map, Value};

use super::auth::auth_id_text;
use super::support::{current_user, forbidden, not_found};
use crate::i18n::Text;
use crate::panel::Panel;
use crate::schema::{Locale, TableDensity, TablePreferencePayload};
use crate::table::TableSpec;
use crate::table_preferences::{self, MAX_BODY_BYTES, MAX_COLUMNS};

fn put_limit() -> Limit {
    Limit::per(30, 1.minutes())
}

/// Resolves `{table_key}` (either a resource slug or `page--{page}--{block}`) and verifies that the
/// panel has `table_preferences` on, the table exists and is `customizable`, and `user` may view it.
fn resolve_table<U: Authenticatable>(panel: &Panel<U>, user: &U, table_key: &str) -> laravel::Result<TableSpec> {
    if !panel.table_preferences {
        return Err(not_found());
    }
    if table_key.starts_with("page--") {
        for page in panel.custom_pages() {
            if let Some(block) = page.find_table_by_key(table_key) {
                let spec = block.table_spec();
                if !spec.customizable {
                    return Err(not_found());
                }
                if !page.allows(user) || !block.can_view_any(user) {
                    return Err(forbidden());
                }
                return Ok(spec.clone());
            }
        }
        return Err(not_found());
    }

    let resource = panel.find_resource(table_key).ok_or_else(not_found)?;
    let spec = resource.table();
    if !spec.customizable {
        return Err(not_found());
    }
    if !resource.can_view_any(user) {
        return Err(forbidden());
    }
    Ok(spec)
}

fn validate_payload(
    raw: Map<String, Value>,
    spec: &TableSpec,
    locale: Locale,
) -> laravel::Result<TablePreferencePayload> {
    for key in raw.keys() {
        if !matches!(key.as_str(), "column_order" | "hidden_columns" | "density") {
            invalid!(body => Text::TablePrefInvalidPayload.get(locale));
        }
    }

    let declared = spec.declared_column_names();
    let declared_set: HashSet<&str> = declared.iter().map(String::as_str).collect();
    let locked = spec.resolved_locked_columns();
    let locked_set: HashSet<&str> = locked.iter().map(String::as_str).collect();

    let column_order = parse_column_list(raw.get("column_order"), "column_order", &declared_set, None, locale)?;
    let hidden_columns = parse_column_list(
        raw.get("hidden_columns"),
        "hidden_columns",
        &declared_set,
        Some(&locked_set),
        locale,
    )?;

    if !declared.is_empty() && hidden_columns.len() >= declared.len() {
        invalid!(hidden_columns => Text::TablePrefLockedColumn.get(locale));
    }

    let density = match raw.get("density").and_then(Value::as_str) {
        Some("default") => TableDensity::Default,
        Some("compact") => TableDensity::Compact,
        _ => invalid!(density => Text::TablePrefInvalidDensity.get(locale)),
    };

    Ok(TablePreferencePayload {
        column_order,
        hidden_columns,
        density,
    })
}

fn parse_column_list(
    value: Option<&Value>,
    field: &str,
    declared: &HashSet<&str>,
    locked: Option<&HashSet<&str>>,
    locale: Locale,
) -> laravel::Result<Vec<String>> {
    let Some(arr) = value.and_then(Value::as_array) else {
        return Err(validation_error(field, Text::TablePrefInvalidPayload.get(locale)));
    };
    if arr.len() > MAX_COLUMNS {
        return Err(validation_error(field, Text::TablePrefTooManyColumns.get(locale)));
    }
    let mut seen = HashSet::with_capacity(arr.len());
    let mut out = Vec::with_capacity(arr.len());
    for item in arr {
        let Some(name) = item.as_str() else {
            return Err(validation_error(field, Text::TablePrefInvalidPayload.get(locale)));
        };
        if !seen.insert(name) {
            return Err(validation_error(field, Text::TablePrefDuplicateColumn.get(locale)));
        }
        if !declared.contains(name) {
            return Err(validation_error(field, Text::TablePrefUnknownColumn.get(locale)));
        }
        if let Some(locked_set) = locked
            && locked_set.contains(name)
        {
            return Err(validation_error(field, Text::TablePrefLockedColumn.get(locale)));
        }
        out.push(name.to_owned());
    }
    Ok(out)
}

fn validation_error(field: &str, message: &str) -> laravel::Error {
    ValidationError::Invalid(InvalidInput::new().with(field, message)).into()
}

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(table_key): Params<String>,
) -> laravel::Result<Json<TablePreferencePayload>> {
    let user = current_user(&auth).await?;
    let spec = resolve_table(&panel, &user, &table_key)?;
    let user_id = auth_id_text(&user)?;
    let payload = table_preferences::load(&panel.id, &user_id, &table_key, &spec).await?;
    Ok(Json(payload))
}

pub(crate) async fn update<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(table_key): Params<String>,
    request: Request,
) -> laravel::Result<Json<TablePreferencePayload>> {
    let user = current_user(&auth).await?;
    let spec = resolve_table(&panel, &user, &table_key)?;
    let user_id = auth_id_text(&user)?;

    rate_limit::attempt(&format!("tinoleaf:{}:table-prefs:{user_id}", panel.id), put_limit()).await??;

    if let Some(len) = request
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.trim().parse::<usize>().ok())
        && len > MAX_BODY_BYTES
    {
        invalid!(body => Text::TablePrefBodyTooLarge.get(panel.locale));
    }
    let raw_val: Value = request
        .json()
        .map_err(|_| validation_error("body", Text::TablePrefInvalidPayload.get(panel.locale)))?;
    if serde_json::to_vec(&raw_val).map_or(usize::MAX, |bytes| bytes.len()) > MAX_BODY_BYTES {
        invalid!(body => Text::TablePrefBodyTooLarge.get(panel.locale));
    }
    let Some(raw) = raw_val.as_object().cloned() else {
        invalid!(body => Text::TablePrefInvalidPayload.get(panel.locale));
    };
    let payload = validate_payload(raw, &spec, panel.locale)?;

    table_preferences::save(&panel.id, &user_id, &table_key, &payload).await?;
    Ok(Json(payload))
}

pub(crate) async fn destroy<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(table_key): Params<String>,
) -> laravel::Result<StatusCode> {
    let user = current_user(&auth).await?;
    let _spec = resolve_table(&panel, &user, &table_key)?;
    let user_id = auth_id_text(&user)?;
    table_preferences::delete(&panel.id, &user_id, &table_key).await?;
    Ok(StatusCode::NO_CONTENT)
}
