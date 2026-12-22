//! `GET {path}/_tab-counts/{resource}`, `GET|POST {path}/_views/{resource}`, and
//! `PATCH|DELETE {path}/_views/{resource}/{id}` (`schema/v1/http-contract.md` §4).
//!
//! Security check order:
//! - `_tab-counts`: `401` -> `403` panel -> `404` unknown resource or no `badge: true` tab -> `403` `!can_view_any`
//!   -> `429` rate limit (60/min/user) -> `COUNT(*)` over live rows inside `R::query(user)`.
//! - `_views` `GET`: `401` -> `403` panel -> `404` saved_views off on panel/table -> `403` `!can_view_any`.
//! - `_views` `POST`: `401` -> `403` panel -> `404` saved_views off -> `403` `!can_view_any` ->
//!   if `is_shared == true` check `panel.can_share_views(user)` (`403` before `422`!) -> `429` (20/min/user)
//!   -> body <= 16 KB -> validate `name`, `state` (same rules as `_rows` & `_table-preferences`), and caps -> `201`.
//! - `_views/{id}` `PATCH` / `DELETE`: load row in `(panel_id, resource)`: missing or another user's personal
//!   view -> `404` (even for admins!); shared view or promoting `is_shared` to `true` requires
//!   `panel.can_share_views(user)` (`403` before `422`!).

use std::collections::{BTreeMap, HashSet};
use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{Json, Request, StatusCode};
use laravel::model::Model;
use laravel::rate_limit::{self, Limit};
use laravel::routing::Params;
use laravel::time::ToSpan;
use laravel::validation::{InvalidInput, ValidationError};
use serde_json::{Map, Value};

use super::auth::auth_id_text;
use super::support::{current_user, forbidden, not_found};
use super::trash;
use crate::filter::query::{MAX_RULES_BYTES, evaluate_rules, evaluate_table_filter};
use crate::i18n::Text;
use crate::panel::{ErasedResource, Panel};
use crate::resource::Resource;
use crate::saved_views::{
    self, MAX_BODY_BYTES, MAX_NAME_CHARS, MAX_SHARED_VIEWS_PER_RESOURCE, MAX_VIEWS_PER_USER_RESOURCE,
};
use crate::schema::{
    FilterQuery, Locale, SavedViewItem, SavedViewState, SavedViewsListResponse, SortDirection, TabCountsResponse,
};
use crate::search::MAX_QUERY_CHARS;
use crate::table::{Table, TableSpec};
use crate::table_preferences::MAX_COLUMNS;

fn tab_counts_limit() -> Limit {
    Limit::per(60, 1.minutes())
}

fn write_views_limit() -> Limit {
    Limit::per(20, 1.minutes())
}

fn validation_error(field: &str, message: &str) -> laravel::Error {
    ValidationError::Invalid(InvalidInput::new().with(field, message)).into()
}

fn parse_view_id(raw: &str) -> Option<u64> {
    if raw.is_empty() || (raw.len() > 1 && raw.starts_with('0')) || !raw.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    raw.parse::<u64>().ok().filter(|id| *id > 0)
}

fn resolve_saved_views_resource<'a, U: Authenticatable>(
    panel: &'a Panel<U>,
    user: &U,
    slug: &str,
) -> laravel::Result<(&'a Arc<dyn ErasedResource<U>>, TableSpec)> {
    if !panel.has_saved_views() {
        return Err(not_found());
    }
    let resource = panel.find_resource(slug).ok_or_else(not_found)?;
    let spec = resource.table();
    if !spec.saved_views {
        return Err(not_found());
    }
    if !resource.can_view_any(user) {
        return Err(forbidden());
    }
    Ok((resource, spec))
}

fn read_json_object(request: &Request, locale: Locale) -> laravel::Result<Map<String, Value>> {
    if let Some(len) = request
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.trim().parse::<usize>().ok())
        && len > MAX_BODY_BYTES
    {
        return Err(validation_error("body", Text::SavedViewBodyTooLarge.get(locale)));
    }
    let raw_val: Value = request
        .json()
        .map_err(|_| validation_error("body", Text::SavedViewInvalidPayload.get(locale)))?;
    if serde_json::to_vec(&raw_val).map_or(usize::MAX, |bytes| bytes.len()) > MAX_BODY_BYTES {
        return Err(validation_error("body", Text::SavedViewBodyTooLarge.get(locale)));
    }
    raw_val
        .as_object()
        .cloned()
        .ok_or_else(|| validation_error("body", Text::SavedViewInvalidPayload.get(locale)))
}

fn validate_name(raw: Option<&Value>, locale: Locale) -> laravel::Result<String> {
    let Some(text) = raw.and_then(Value::as_str) else {
        return Err(validation_error("name", Text::SavedViewNameRequired.get(locale)));
    };
    let trimmed = text.trim();
    let len = trimmed.chars().count();
    if !(1..=MAX_NAME_CHARS).contains(&len) {
        return Err(validation_error("name", Text::SavedViewNameRequired.get(locale)));
    }
    Ok(trimmed.to_owned())
}

fn parse_column_list(
    value: &Value,
    field: &str,
    declared: &HashSet<&str>,
    locked: Option<&HashSet<&str>>,
    locale: Locale,
) -> laravel::Result<Vec<String>> {
    let Some(arr) = value.as_array() else {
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

/// Computes `COUNT(*)` for each `badge: true` tab on resource `R` strictly over `trash::live::<R>(user)`.
pub(crate) async fn tab_counts_for<R: Resource>(
    user: &R::User,
    table: &TableSpec,
) -> laravel::Result<TabCountsResponse> {
    let mut counts = BTreeMap::new();
    for tab in &table.tabs {
        if !tab.schema.badge {
            continue;
        }
        let mut builder = trash::live::<R>(user);
        if !tab.schema.is_all {
            builder = tab.apply::<R::Model, R::User>(builder, user);
        }
        let count = builder.count().await?;
        counts.insert(tab.schema.slug.clone(), count);
    }
    Ok(TabCountsResponse { counts })
}

/// Validates a submitted `SavedViewState` JSON object against resource `R`'s table using the exact same
/// rules as `_rows` and `_table-preferences`.
pub(crate) fn validate_state_for<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    raw_state: &Value,
) -> laravel::Result<SavedViewState> {
    let locale = panel.locale;
    let Some(obj) = raw_state.as_object() else {
        return Err(validation_error("state", Text::SavedViewInvalidPayload.get(locale)));
    };
    for key in obj.keys() {
        if !matches!(
            key.as_str(),
            "tab" | "q" | "filters" | "rules" | "sort" | "dir" | "column_order" | "hidden_columns"
        ) {
            return Err(validation_error("state", Text::SavedViewInvalidPayload.get(locale)));
        }
    }

    let table = R::table(Table::new()).into_spec();
    let model_table = <R::Model as Model>::META.table;

    let tab = match obj.get("tab") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) if s.is_empty() => None,
        Some(Value::String(slug)) => {
            if !table.tabs.iter().any(|t| t.schema.slug == *slug) {
                return Err(validation_error("tab", Text::UnknownTab.get(locale)));
            }
            Some(slug.clone())
        }
        Some(_) => return Err(validation_error("tab", Text::UnknownTab.get(locale))),
    };

    let q = match obj.get("q") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => {
            if s.chars().count() > MAX_QUERY_CHARS {
                return Err(validation_error("q", Text::SearchTooLong.get(locale)));
            }
            let trimmed = s.trim();
            (!trimmed.is_empty()).then(|| trimmed.to_owned())
        }
        Some(_) => return Err(validation_error("q", Text::SavedViewInvalidPayload.get(locale))),
    };

    let mut filters = BTreeMap::new();
    match obj.get("filters") {
        None | Some(Value::Null) => {}
        Some(Value::Object(map)) => {
            for (name, val) in map {
                match val {
                    Value::Null => continue,
                    Value::String(s) if s.is_empty() => continue,
                    Value::String(s) => {
                        if s.chars().count() > 200 {
                            return Err(validation_error(
                                &format!("filter.{name}"),
                                Text::UnknownFilter.get(locale),
                            ));
                        }
                        match evaluate_table_filter(&table.filters, model_table, &panel.timezone, name, val) {
                            Ok(Some(_)) => {
                                filters.insert(name.clone(), s.clone());
                            }
                            Ok(None) => {}
                            Err(()) => {
                                return Err(validation_error(
                                    &format!("filter.{name}"),
                                    Text::UnknownFilter.get(locale),
                                ));
                            }
                        }
                    }
                    _ => {
                        return Err(validation_error(
                            &format!("filter.{name}"),
                            Text::UnknownFilter.get(locale),
                        ));
                    }
                }
            }
        }
        Some(_) => return Err(validation_error("filters", Text::SavedViewInvalidPayload.get(locale))),
    }

    let rules = match obj.get("rules") {
        None | Some(Value::Null) => None,
        Some(raw_rules) => {
            let parsed: FilterQuery = serde_json::from_value(raw_rules.clone())
                .map_err(|_| validation_error("rules", Text::InvalidFilterRules.get(locale)))?;
            let encoded = serde_json::to_string(&parsed)
                .map_err(|_| validation_error("rules", Text::InvalidFilterRules.get(locale)))?;
            if encoded.len() > MAX_RULES_BYTES {
                return Err(validation_error("rules", Text::InvalidFilterRules.get(locale)));
            }
            match evaluate_rules::<R::Model, R::User>(panel, user, &table, Some(&Value::String(encoded)))? {
                Ok(Some(_)) => Some(parsed),
                Ok(None) | Err(()) => return Err(validation_error("rules", Text::InvalidFilterRules.get(locale))),
            }
        }
    };

    let sort = match obj.get("sort") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) if s.is_empty() => None,
        Some(Value::String(name)) => {
            let Some(col_spec) = super::rows::find_sortable_column(&table, name) else {
                return Err(validation_error("sort", Text::UnknownSort.get(locale)));
            };
            if let Some(rel) = &col_spec.relation
                && !rel.target_can_view_any(panel, user)
            {
                return Err(validation_error("sort", Text::UnknownSort.get(locale)));
            }
            Some(col_spec.schema.name.clone())
        }
        Some(_) => return Err(validation_error("sort", Text::UnknownSort.get(locale))),
    };

    let dir = match obj.get("dir") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) if s.is_empty() => None,
        Some(Value::String(s)) if s == "asc" => Some(SortDirection::Asc),
        Some(Value::String(s)) if s == "desc" => Some(SortDirection::Desc),
        Some(_) => return Err(validation_error("dir", Text::UnknownDirection.get(locale))),
    };

    let declared = table.declared_column_names();
    let declared_set: HashSet<&str> = declared.iter().map(String::as_str).collect();
    let locked = table.resolved_locked_columns();
    let locked_set: HashSet<&str> = locked.iter().map(String::as_str).collect();

    let column_order = match obj.get("column_order") {
        None | Some(Value::Null) => Vec::new(),
        Some(v) => parse_column_list(v, "column_order", &declared_set, None, locale)?,
    };
    let hidden_columns = match obj.get("hidden_columns") {
        None | Some(Value::Null) => Vec::new(),
        Some(v) => {
            let hidden = parse_column_list(v, "hidden_columns", &declared_set, Some(&locked_set), locale)?;
            if !declared.is_empty() && hidden.len() >= declared.len() {
                return Err(validation_error(
                    "hidden_columns",
                    Text::TablePrefLockedColumn.get(locale),
                ));
            }
            hidden
        }
    };

    Ok(SavedViewState {
        tab,
        q,
        filters,
        rules,
        sort,
        dir,
        column_order,
        hidden_columns,
    })
}

pub(crate) async fn tab_counts<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(slug): Params<String>,
) -> laravel::Result<Json<TabCountsResponse>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let spec = resource.table();
    if !spec.tabs.iter().any(|t| t.schema.badge) {
        return Err(not_found());
    }
    if !resource.can_view_any(&user) {
        return Err(forbidden());
    }
    let user_id = auth_id_text(&user)?;
    rate_limit::attempt(
        &format!("tinoleaf:{}:tab-counts:{user_id}", panel.id),
        tab_counts_limit(),
    )
    .await??;

    let response = resource.tab_counts(&user).await?;
    Ok(Json(response))
}

pub(crate) async fn index<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(slug): Params<String>,
) -> laravel::Result<Json<SavedViewsListResponse>> {
    let user = current_user(&auth).await?;
    let (_resource, spec) = resolve_saved_views_resource(&panel, &user, &slug)?;
    let user_id = auth_id_text(&user)?;
    let items = saved_views::list_for_user(&panel, &user, &user_id, &slug, &spec).await?;
    Ok(Json(SavedViewsListResponse { items }))
}

pub(crate) async fn store<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(slug): Params<String>,
    request: Request,
) -> laravel::Result<(StatusCode, Json<SavedViewItem>)> {
    let user = current_user(&auth).await?;
    let (resource, spec) = resolve_saved_views_resource(&panel, &user, &slug)?;
    let user_id = auth_id_text(&user)?;
    let locale = panel.locale;

    // Inspect JSON first enough to enforce `can_share` (`403` before `422`) when `is_shared: true` is sent,
    // while rate-limiting write attempts per user.
    rate_limit::attempt(
        &format!("tinoleaf:{}:saved-views:{user_id}", panel.id),
        write_views_limit(),
    )
    .await??;

    let raw = read_json_object(&request, locale)?;
    if raw.get("is_shared").and_then(Value::as_bool) == Some(true) && !panel.can_share_views(&user) {
        return Err(forbidden());
    }

    for key in raw.keys() {
        if !matches!(key.as_str(), "name" | "is_shared" | "state") {
            return Err(validation_error("body", Text::SavedViewInvalidPayload.get(locale)));
        }
    }

    let is_shared = match raw.get("is_shared") {
        None => false,
        Some(Value::Bool(b)) => *b,
        Some(_) => return Err(validation_error("is_shared", Text::SavedViewInvalidPayload.get(locale))),
    };

    let name = validate_name(raw.get("name"), locale)?;
    let Some(raw_state) = raw.get("state") else {
        return Err(validation_error("state", Text::SavedViewInvalidPayload.get(locale)));
    };
    let state = resource.validate_saved_view_state(&panel, &user, raw_state)?;

    let owner_count = saved_views::count_for_owner(&panel.id, &slug, &user_id).await?;
    if owner_count >= MAX_VIEWS_PER_USER_RESOURCE {
        return Err(validation_error("name", Text::SavedViewLimitReached.get(locale)));
    }
    if is_shared {
        let shared_count = saved_views::count_shared(&panel.id, &slug).await?;
        if shared_count >= MAX_SHARED_VIEWS_PER_RESOURCE {
            return Err(validation_error("name", Text::SavedViewLimitReached.get(locale)));
        }
    }

    let row = saved_views::insert_view(&panel.id, &slug, &user_id, name, is_shared, &state).await?;
    let item = saved_views::to_item(&panel, &user, &user_id, panel.can_share_views(&user), &spec, row);
    Ok((StatusCode::CREATED, Json(item)))
}

pub(crate) async fn update<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, raw_id)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Json<SavedViewItem>> {
    let user = current_user(&auth).await?;
    let (resource, spec) = resolve_saved_views_resource(&panel, &user, &slug)?;
    let user_id = auth_id_text(&user)?;
    let locale = panel.locale;

    let id = parse_view_id(&raw_id).ok_or_else(not_found)?;
    let stored = saved_views::find_in_resource(&panel.id, &slug, id)
        .await?
        .ok_or_else(not_found)?;

    // Another user's personal view is completely invisible (`404`, even for panel admins).
    if !stored.is_shared && stored.owner_id != user_id {
        return Err(not_found());
    }
    // Existing shared views require `can_share` (`403` before `422` / body checks).
    if stored.is_shared && !panel.can_share_views(&user) {
        return Err(forbidden());
    }

    rate_limit::attempt(
        &format!("tinoleaf:{}:saved-views:{user_id}", panel.id),
        write_views_limit(),
    )
    .await??;

    let raw = read_json_object(&request, locale)?;
    if raw.get("is_shared").and_then(Value::as_bool) == Some(true) && !panel.can_share_views(&user) {
        return Err(forbidden());
    }

    for key in raw.keys() {
        if !matches!(key.as_str(), "name" | "is_shared" | "state" | "position") {
            return Err(validation_error("body", Text::SavedViewInvalidPayload.get(locale)));
        }
    }

    let next_name = match raw.get("name") {
        None => stored.name.clone(),
        Some(v) => validate_name(Some(v), locale)?,
    };

    let next_shared = match raw.get("is_shared") {
        None => stored.is_shared,
        Some(Value::Bool(b)) => *b,
        Some(_) => return Err(validation_error("is_shared", Text::SavedViewInvalidPayload.get(locale))),
    };

    if next_shared && !stored.is_shared {
        let shared_count = saved_views::count_shared(&panel.id, &slug).await?;
        if shared_count >= MAX_SHARED_VIEWS_PER_RESOURCE {
            return Err(validation_error("is_shared", Text::SavedViewLimitReached.get(locale)));
        }
    }

    let next_state_json = match raw.get("state") {
        None => stored.state.clone(),
        Some(raw_state) => {
            let validated = resource.validate_saved_view_state(&panel, &user, raw_state)?;
            serde_json::to_string(&validated)?
        }
    };

    let next_position = match raw.get("position") {
        None => stored.position,
        Some(v) => {
            let Some(pos) = v.as_i64().and_then(|n| i32::try_from(n).ok()) else {
                return Err(validation_error("position", Text::SavedViewInvalidPayload.get(locale)));
            };
            if !(0..=10_000).contains(&pos) {
                return Err(validation_error("position", Text::SavedViewInvalidPayload.get(locale)));
            }
            pos
        }
    };

    let updated = saved_views::update_view(stored.id, next_name, next_shared, next_state_json, next_position).await?;
    let item = saved_views::to_item(&panel, &user, &user_id, panel.can_share_views(&user), &spec, updated);
    Ok(Json(item))
}

pub(crate) async fn destroy<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, raw_id)): Params<(String, String)>,
) -> laravel::Result<StatusCode> {
    let user = current_user(&auth).await?;
    let (_resource, _spec) = resolve_saved_views_resource(&panel, &user, &slug)?;
    let user_id = auth_id_text(&user)?;

    let id = parse_view_id(&raw_id).ok_or_else(not_found)?;
    let stored = saved_views::find_in_resource(&panel.id, &slug, id)
        .await?
        .ok_or_else(not_found)?;

    if !stored.is_shared && stored.owner_id != user_id {
        return Err(not_found());
    }
    if stored.is_shared && !panel.can_share_views(&user) {
        return Err(forbidden());
    }

    saved_views::delete_view(stored.id).await?;
    Ok(StatusCode::NO_CONTENT)
}
