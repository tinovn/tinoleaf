//! Runtime HTTP endpoints for custom pages (`kind = "custom"`, `schema/v1/http-contract.md` §4):
//! - `GET {path}/_pages/{page}/_tables/{block}`
//! - `GET {path}/_pages/{page}/_forms/{block}`
//! - `PUT {path}/_pages/{page}/_forms/{block}`
//! - `GET {path}/_pages/{page}/_forms/{block}/_options/{field}`
//! - `POST {path}/_pages/{page}/_forms/{block}/_options/{field_path}`
//! - `POST {path}/_pages/{page}/_actions/{action}`
//!
//! Authorization (`401` → `403` panel → `404` page/block/action → `403` `page.can_access` → `403`
//! `R::can_view_any` / `block.can_save` / `action.can_run`) always runs before reading or validating any
//! query or body (`403` beats `413` and `422`).

use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{IntoResponse, Json, Request, Response, StatusCode};
use laravel::routing::Params;
use laravel::validation::{InvalidInput, ValidationError, invalid};
use serde_json::{Map, Value, json};

use super::actions::{checked_reason, context as action_context};
use super::options::{MAX_SERVER_CHOICES, OptionsQuery, invalid_field, parse_options_request};
use super::options_access::at_path;
use super::records::{
    check_field_relations, merge_validation_result_with_deferred, merged_context_form, normalize_state_value,
    prepare_action_data, prepare_write,
};
use super::rows::RowsQuery;
use super::support::{current_user, forbidden, not_found, related_titles, text};
use crate::commands::sensitive_fields::{self, Reason};
use crate::custom_page::{ErasedPageForm, PageFormContext};
use crate::field::{FieldSpec, OptionsContext, evaluate_field_states, format_json_for_read};
use crate::i18n::Text;
use crate::panel::Panel;
use crate::schema::{ActionRequest, ActionResult, Choice, FieldKind, Options, Record, RecordInput, RowCan};
use crate::search::{self, MAX_QUERY_CHARS};
use crate::validation_text::translate_invalid_input;
use crate::value::JsonStorage;

/// Maximum JSON payload size accepted by `PUT {path}/_pages/{page}/_forms/{block}` (256 KB).
const MAX_FORM_BODY_BYTES: usize = 256 * 1024;

/// `GET {path}/_pages/{page}/_tables/{block}`
pub(crate) async fn table_rows<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((page_slug, block_id)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Json<Value>> {
    let user = current_user(&auth).await?;
    let page = panel.find_custom_page(&page_slug).ok_or_else(not_found)?;
    let block = page.find_table(&block_id).ok_or_else(not_found)?;
    if !page.allows(&user) || !block.can_view_any(&user) {
        return Err(forbidden());
    }
    let query: RowsQuery = request.query().await?;
    Ok(Json(block.rows(&panel, &user, query).await?))
}

/// `GET {path}/_pages/{page}/_forms/{block}`
pub(crate) async fn show_form<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((page_slug, block_id)): Params<(String, String)>,
) -> laravel::Result<Json<Record>> {
    let user = Arc::new(current_user(&auth).await?);
    let page = panel.find_custom_page(&page_slug).ok_or_else(not_found)?;
    let block = page.find_form(&block_id).ok_or_else(not_found)?;
    if !page.allows(&user) {
        return Err(forbidden());
    }
    let ctx = PageFormContext {
        user: Arc::clone(&user),
        locale: panel.locale,
        timezone: panel.timezone.clone(),
    };
    let raw = block.fill(ctx).await?;
    let raw_map = match raw {
        Value::Object(map) => map,
        _ => Map::new(),
    };
    let fields = &block.form_spec().fields;
    let mut data = Map::with_capacity(fields.len());
    let mut labels = BTreeMap::new();
    let mut multi_labels = BTreeMap::new();

    for field in fields {
        let name = field.schema.name.as_str();
        // Defense in depth: credential/secret fields never leave the server in JSON.
        if matches!(
            sensitive_fields::reason(name, false, false, false),
            Some(Reason::Credential)
        ) {
            continue;
        }
        let mut value = raw_map
            .get(name)
            .cloned()
            .or_else(|| field.schema.default.clone())
            .unwrap_or(Value::Null);
        value = normalize_state_value(field, value);
        if matches!(field.schema.kind, FieldKind::Json { .. }) && !value.is_null() {
            let storage = field.json_storage.unwrap_or(JsonStorage::Value);
            value = format_json_for_read(storage, value);
        }
        if let (Some(relation), Value::Array(items)) = (&field.relation, &value) {
            let keys: Vec<String> = items.iter().filter(|item| !item.is_null()).map(text).collect();
            if !keys.is_empty() {
                let found = related_titles(&panel, &user, relation, keys).await?;
                let titles: BTreeMap<String, String> = found
                    .into_iter()
                    .filter(|(_, title)| !title.is_null())
                    .map(|(k, title)| (k, text(&title)))
                    .collect();
                if !titles.is_empty() {
                    multi_labels.insert(name.to_owned(), titles);
                }
            }
        }
        if let (Some(relation), Value::String(related)) = (&field.relation, &value)
            && !related.is_empty()
        {
            let title = related_titles(&panel, &user, relation, vec![related.clone()])
                .await?
                .remove(related);
            if let Some(title) = title.filter(|title| !title.is_null()) {
                labels.insert(name.to_owned(), text(&title));
            }
        }
        data.insert(name.to_owned(), value);
    }

    let can = RowCan {
        view: false,
        update: block.can_save(&user),
        delete: false,
        restore: false,
        force_delete: false,
        trashed: false,
        actions: BTreeMap::new(),
        editable_columns: Vec::new(),
    };
    Ok(Json(Record {
        key: block_id,
        data,
        labels,
        multi_labels,
        files: BTreeMap::new(),
        can,
        version: None,
    }))
}

/// Builds the held state map of declared fields from `block.fill(ctx)` for `PUT` condition evaluation.
async fn load_held_state<U: Authenticatable>(
    block: &Arc<dyn ErasedPageForm<U>>,
    ctx: PageFormContext<U>,
) -> laravel::Result<Map<String, Value>> {
    let raw = block.fill(ctx).await?;
    let raw_map = match raw {
        Value::Object(map) => map,
        _ => Map::new(),
    };
    let mut held = Map::new();
    for field in &block.form_spec().fields {
        let name = &field.schema.name;
        if matches!(
            sensitive_fields::reason(name, false, false, false),
            Some(Reason::Credential)
        ) {
            continue;
        }
        if let Some(val) = raw_map.get(name).cloned().or_else(|| field.schema.default.clone()) {
            held.insert(name.clone(), normalize_state_value(field, val));
        }
    }
    Ok(held)
}

/// Restores `held` values for fields that are visible (`!hidden`) and locked (`disabled` or `disabled_when`),
/// so full `PUT` validation sees the server's current `fill` value while rejecting client tampering.
fn restore_visible_locked_fields(
    fields: &[FieldSpec],
    submitted: &Map<String, Value>,
    held: &Map<String, Value>,
    prepared_body: &mut Map<String, Value>,
) {
    let mut state = Map::with_capacity(fields.len());
    for field in fields {
        let name = &field.schema.name;
        let base = held
            .get(name)
            .cloned()
            .or_else(|| field.schema.default.clone())
            .unwrap_or(Value::Null);
        state.insert(name.clone(), base);
    }
    for field in fields {
        if field.schema.disabled {
            continue;
        }
        let name = &field.schema.name;
        if let Some(val) = submitted.get(name) {
            state.insert(name.clone(), normalize_state_value(field, val.clone()));
        }
    }
    let eval = evaluate_field_states(fields, &mut state);
    for (idx, field) in fields.iter().enumerate() {
        if eval.hidden[idx] {
            continue;
        }
        if field.schema.disabled || eval.locked[idx] {
            let name = &field.schema.name;
            if let Some(val) = held.get(name).cloned().or_else(|| field.schema.default.clone())
                && !val.is_null()
            {
                prepared_body.insert(name.clone(), val);
            }
        }
    }
}

fn check_body_size_limit(request: &Request) -> laravel::Result<Map<String, Value>> {
    if let Some(len) = request
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<usize>().ok())
        && len > MAX_FORM_BODY_BYTES
    {
        return Err(laravel::abort_with(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Form payload exceeds 256 KB.",
        ));
    }
    let value: Value = request
        .json()
        .map_err(|err| ValidationError::Invalid(InvalidInput::new().with("body", err.to_string())))?;
    let encoded_len = serde_json::to_vec(&value).map_or(0, |b| b.len());
    if encoded_len > MAX_FORM_BODY_BYTES {
        return Err(laravel::abort_with(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Form payload exceeds 256 KB.",
        ));
    }
    match value {
        Value::Object(map) => Ok(map),
        _ => Err(ValidationError::Invalid(InvalidInput::new().with("body", "Expected JSON object.")).into()),
    }
}

/// `PUT {path}/_pages/{page}/_forms/{block}`
pub(crate) async fn save_form<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((page_slug, block_id)): Params<(String, String)>,
    mut request: Request,
) -> laravel::Result<Json<ActionResult>> {
    let user = Arc::new(current_user(&auth).await?);
    let page = panel.find_custom_page(&page_slug).ok_or_else(not_found)?;
    let block = page.find_form(&block_id).ok_or_else(not_found)?;
    // Authorization BEFORE reading or validating the payload (`403` beats `413` and `422`).
    if !page.allows(&user) || !block.can_save(&user) {
        return Err(forbidden());
    }
    let raw_submitted = check_body_size_limit(&request)?;
    let ctx = PageFormContext {
        user: Arc::clone(&user),
        locale: panel.locale,
        timezone: panel.timezone.clone(),
    };
    let held = load_held_state(block, ctx.clone()).await?;
    let fields = &block.form_spec().fields;
    // Standalone `JsonInput` without a model column defaults to JSON value compaction/validation.
    let mut normalized_fields = fields.clone();
    for f in &mut normalized_fields {
        if matches!(f.schema.kind, FieldKind::Json { .. }) && f.json_storage.is_none() {
            f.json_storage = Some(JsonStorage::Text);
        }
    }
    let mut prepared = prepare_write(panel.locale, &normalized_fields, &mut request, Some(&held))?;
    restore_visible_locked_fields(&normalized_fields, &raw_submitted, &held, &mut prepared.body);
    check_field_relations(&panel, &user, &normalized_fields, &prepared.body).await?;
    let form_for_options = merged_context_form(&normalized_fields, &prepared.body, &held);
    super::options::check_field_options(
        panel.locale,
        Arc::clone(&user),
        None,
        &form_for_options,
        &prepared.option_checks,
    )
    .await?;
    let result = block
        .validate_and_save(&panel, ctx, &request, &prepared.body, prepared.deferred_errors)
        .await?;
    Ok(Json(result))
}

/// `GET {path}/_pages/{page}/_forms/{block}/_options/{field}?q=&action=`
pub(crate) async fn form_options<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((page_slug, block_id, field_name)): Params<(String, String, String)>,
    request: Request,
) -> laravel::Result<Json<Options>> {
    let user = current_user(&auth).await?;
    let page = panel.find_custom_page(&page_slug).ok_or_else(not_found)?;
    let query: OptionsQuery = request.query().await?;
    let relation = if let Some(action_name) = query.action.as_deref() {
        let action = page.find_header_action(action_name).ok_or_else(not_found)?;
        let field = action
            .fields()
            .iter()
            .find(|f| f.schema.name == field_name)
            .and_then(|f| f.relation.clone())
            .ok_or_else(not_found)?;
        if !page.allows(&user) || !action.can_run(&user) {
            return Err(forbidden());
        }
        field
    } else {
        let block = page.find_form(&block_id).ok_or_else(not_found)?;
        let field = block
            .form_spec()
            .fields
            .iter()
            .find(|f| f.schema.name == field_name)
            .and_then(|f| f.relation.clone())
            .ok_or_else(not_found)?;
        if !page.allows(&user) {
            return Err(forbidden());
        }
        field
    };
    let related = panel
        .resources()
        .find(|res| res.model().0 == relation.model)
        .ok_or_else(not_found)?;
    if !related.can_view_any(&user) {
        return Err(forbidden());
    }
    if query.q.chars().count() > MAX_QUERY_CHARS {
        invalid!(q => Text::SearchTooLong.get(panel.locale));
    }
    let data = related.choices(&user, relation.title, &query.q).await?;
    Ok(Json(Options { data }))
}

/// `POST {path}/_pages/{page}/_forms/{block}/_options/{field_path}`
pub(crate) async fn form_server_options<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((page_slug, block_id, field_path)): Params<(String, String, String)>,
    request: Request,
) -> laravel::Result<Response> {
    let user = Arc::new(current_user(&auth).await?);
    let page = panel.find_custom_page(&page_slug).ok_or_else(not_found)?;
    let block = page.find_form(&block_id).ok_or_else(not_found)?;
    if !page.allows(&user) {
        return Err(forbidden());
    }
    let field = at_path(block.form_spec().fields.clone(), &field_path).ok_or_else(not_found)?;
    let provider = field.options_provider.as_ref().ok_or_else(not_found)?;
    let provider = provider
        .as_provider::<U>()
        .ok_or_else(|| laravel::abort_with(500, "Mismatched options_using user type."))?;
    let locale = panel.locale;
    let raw: Map<String, Value> = request.json().map_err(|_| invalid_field(locale, "body"))?;
    let parsed = parse_options_request(locale, &raw)?;
    let ctx = OptionsContext {
        user,
        locale,
        record: None,
        form: parsed.form,
        item: parsed.item,
        item_index: parsed.item_index,
        q: parsed.q.clone(),
    };
    let choices: Vec<Choice> = match provider.load(ctx).await {
        Ok(choices) => choices,
        Err(error) => {
            laravel::report(error.context(format!(
                "Tinoleaf custom page `{page_slug}` form `{block_id}` options_using `{field_path}`"
            )));
            let body = json!({ "message": "Could not load field options." });
            return Ok((StatusCode::INTERNAL_SERVER_ERROR, Json(body)).into_response());
        }
    };
    let needle = search::fold(parsed.q.trim());
    let data: Vec<Choice> = choices
        .into_iter()
        .filter(|choice| needle.is_empty() || search::fold(&choice.label).contains(&needle))
        .take(MAX_SERVER_CHOICES)
        .collect();
    Ok(Json(Options { data }).into_response())
}

/// `POST {path}/_pages/{page}/_actions/{action}`
pub(crate) async fn run_action<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((page_slug, action_name)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Json<ActionResult>> {
    let user = Arc::new(current_user(&auth).await?);
    let page = panel.find_custom_page(&page_slug).ok_or_else(not_found)?;
    let action = page.find_header_action(&action_name).ok_or_else(not_found)?;
    if action.schema().link {
        return Err(not_found());
    }
    // Authorization BEFORE reading or validating body/reason/fields (`403` beats `422`).
    if !page.allows(&user) || !action.can_run(&user) {
        return Err(forbidden());
    }
    let raw: RecordInput = request.json().unwrap_or_default();
    let body: ActionRequest = serde_json::from_value(Value::Object(raw))
        .map_err(|err| ValidationError::Invalid(InvalidInput::new().with("body", err.to_string())))?;
    let reason = checked_reason(panel.locale, action.schema(), body.reason.as_deref())?;
    let data = body.data.unwrap_or_default();
    let prepared = prepare_action_data(panel.locale, action.fields(), data)?;
    let labels: HashMap<String, String> = action
        .fields()
        .iter()
        .map(|f| (f.schema.name.clone(), f.schema.label.clone()))
        .collect();
    let input = merge_validation_result_with_deferred(
        action.validate_input(Some(&request), Some(&prepared.body)).await,
        prepared.deferred_errors,
        "data.",
    )
    .map_err(|err| match err.downcast_ref::<InvalidInput>() {
        Some(invalid) if panel.locale != crate::schema::Locale::En => {
            translate_invalid_input(panel.locale, &labels, true, invalid).into()
        }
        _ => err,
    })?;
    check_field_relations(&panel, &user, action.fields(), &prepared.body).await?;
    super::options::check_field_options(
        panel.locale,
        Arc::clone(&user),
        None,
        &prepared.body,
        &prepared.option_checks,
    )
    .await?;
    let ctx = action_context(&panel, &user, reason);
    let mut result = action.run(ctx, input).await?.into_result();
    result.fill_form.clear();
    Ok(Json(result))
}
