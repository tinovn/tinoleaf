//! `_options` endpoints (`schema/v1/http-contract.md` §4, §5):
//! - `GET {path}/_options/{resource}/{name}?q=&record=&action=`: up to 50 choices of a relationship
//!   `select` / `multi_select`, list filter, or custom action dialog field.
//! - `POST {path}/_options/{resource}/{field_path}`: up to 200 choices computed by a field's
//!   `.options_using(..)` callback, after checking permissions via [`super::options_access::options_field`].
//! - [`check_field_options`]: re-validates visible, unlocked `options_using` fields on save.

use std::collections::HashSet;
use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{IntoResponse, Json, Request, Response, StatusCode};
use laravel::model::Model;
use laravel::routing::Params;
use laravel::validation::{InvalidInput, ValidationError, invalid};
use serde_json::{Map, Value, json};

use super::options_access::{self, OptionsField};
use super::records::find;
use super::support::{current_user, fields_and_key, forbidden, not_found, parse_key, text};
use crate::action::{ResolvedAction, resolve_resource_action};
use crate::column::Relation;
use crate::field::{ErasedOptionsProvider, FieldSpec, OptionsContext};
use crate::form::Form;
use crate::i18n::Text;
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{Choice, FieldKind, Locale, Options};
use crate::search::{self, MAX_QUERY_CHARS, qualified};
use crate::table::Table;

/// Most choices `GET _options` returns.
const MAX_CHOICES: u64 = 50;

/// Most choices `POST _options` returns.
pub(crate) const MAX_SERVER_CHOICES: usize = 200;

/// Maximum depth of `item_index` in `OptionsRequest` (at most two repeater levels).
const MAX_ITEM_INDEX_DEPTH: usize = 2;

#[laravel::query]
pub(crate) struct OptionsQuery {
    #[default]
    pub q: String,
    pub record: Option<String>,
    pub action: Option<String>,
}

/// The relation behind `name` once the user may use the form or list that shows it.
pub(crate) async fn relation<R: Resource>(
    user: &R::User,
    name: &str,
    record: Option<&str>,
    action: Option<&str>,
) -> laravel::Result<Relation> {
    if let Some(action) = action {
        return action_relation::<R>(user, name, record, action).await;
    }
    let form = R::form(Form::new()).into_spec();
    let field = form
        .fields
        .into_iter()
        .find(|field| field.schema.name == name)
        .and_then(|field| field.relation);
    if let Some(raw) = record {
        let relation = field.ok_or_else(not_found)?;
        let model = find::<R>(user, raw).await?;
        return if R::can_update(user, &model) {
            Ok(relation)
        } else {
            Err(forbidden())
        };
    }
    let filter = R::table(Table::new())
        .into_spec()
        .filters
        .into_iter()
        .find(|filter| filter.schema.name == name)
        .and_then(|filter| filter.relation);
    match (field, filter) {
        (None, None) => Err(not_found()),
        (Some(relation), _) if R::can_create(user) => Ok(relation),
        (_, Some(relation)) if R::can_view_any(user) => Ok(relation),
        _ => Err(forbidden()),
    }
}

/// The relation behind field `name` of custom action `action`'s dialog, once the user may run it.
async fn action_relation<R: Resource>(
    user: &R::User,
    name: &str,
    record: Option<&str>,
    action: &str,
) -> laravel::Result<Relation> {
    let action = resolve_resource_action::<R>(action).ok_or_else(not_found)?;
    if !R::can_view_any(user) {
        return Err(forbidden());
    }
    let fields = match action {
        ResolvedAction::Record(action) => {
            // Custom actions take only records outside the trash, as `_action` does.
            let key = record
                .and_then(parse_key::<<R::Model as Model>::Key>)
                .ok_or_else(not_found)?;
            let model = super::trash::live::<R>(user).find(key).await?.ok_or_else(not_found)?;
            if !action.can_run(user, &model) {
                return Err(forbidden());
            }
            action.fields().to_vec()
        }
        ResolvedAction::Bulk(action) => action.fields().to_vec(),
        ResolvedAction::Header(action) => {
            if !action.can_run(user) {
                return Err(forbidden());
            }
            action.fields().to_vec()
        }
    };
    fields
        .into_iter()
        .find(|field| field.schema.name == name)
        .and_then(|field| field.relation)
        .ok_or_else(not_found)
}

/// Choices of the related resource `R` outside the trash, by title, found with `q` like `_rows`.
pub(crate) async fn choices<R: Resource>(user: &R::User, title: &'static str, q: &str) -> laravel::Result<Vec<Choice>> {
    if !R::can_view_any(user) {
        return Err(forbidden());
    }
    let mut builder = super::trash::live::<R>(user);
    if let Some(condition) = search::condition::<R::Model>(&[title], q)? {
        builder = builder.filter(condition);
    }
    let models = builder
        .order_by(laravel::db::col(qualified(<R::Model as Model>::META.table, title)).asc())
        .limit(MAX_CHOICES)
        .get()
        .await?;
    models
        .iter()
        .map(|model| {
            let (fields, key) = fields_and_key(model, <R::Model as Model>::META.key.name())?;
            let label = fields.get(title).map(text).unwrap_or_default();
            Ok(Choice { value: key, label })
        })
        .collect()
}

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, name)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Json<Options>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let query: OptionsQuery = request.query().await?;
    let relation = resource
        .relation(&user, &name, query.record.as_deref(), query.action.as_deref())
        .await?;
    let related = panel
        .resources()
        .find(|related| related.model().0 == relation.model)
        .ok_or_else(not_found)?;
    // Permissions first, then the length of `q`.
    if !related.can_view_any(&user) {
        return Err(forbidden());
    }
    if query.q.chars().count() > MAX_QUERY_CHARS {
        invalid!(q => Text::SearchTooLong.get(panel.locale));
    }
    let data = related.choices(&user, relation.title, &query.q).await?;
    Ok(Json(Options { data }))
}

pub(crate) struct ParsedOptionsRequest {
    pub(crate) form: Map<String, Value>,
    pub(crate) item: Option<Map<String, Value>>,
    pub(crate) item_index: Vec<usize>,
    pub(crate) q: String,
}

pub(crate) fn invalid_field(locale: Locale, key: &str) -> laravel::Error {
    ValidationError::Invalid(InvalidInput::new().with(key, Text::OptionsRequestInvalid.get(locale))).into()
}

pub(crate) fn parse_options_request(locale: Locale, raw: &Map<String, Value>) -> laravel::Result<ParsedOptionsRequest> {
    for key in raw.keys() {
        if !matches!(key.as_str(), "record" | "action" | "form" | "item" | "item_index" | "q") {
            return Err(invalid_field(locale, "body"));
        }
    }
    if let Some(Value::String(rec)) = raw.get("record")
        && (rec.is_empty() || rec.contains('/'))
    {
        return Err(invalid_field(locale, "record"));
    }
    let form = match raw.get("form") {
        Some(Value::Object(map)) => map.clone(),
        _ => return Err(invalid_field(locale, "form")),
    };
    let item = match raw.get("item") {
        None | Some(Value::Null) => None,
        Some(Value::Object(map)) => Some(map.clone()),
        Some(_) => return Err(invalid_field(locale, "item")),
    };
    let item_index = match raw.get("item_index") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(items)) => {
            if items.is_empty() || items.len() > MAX_ITEM_INDEX_DEPTH {
                return Err(invalid_field(locale, "item_index"));
            }
            let mut parsed = Vec::with_capacity(items.len());
            for element in items {
                let Some(idx) = element.as_u64().and_then(|n| usize::try_from(n).ok()) else {
                    return Err(invalid_field(locale, "item_index"));
                };
                parsed.push(idx);
            }
            parsed
        }
        Some(_) => return Err(invalid_field(locale, "item_index")),
    };
    let q = match raw.get("q") {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => {
            if s.chars().count() > MAX_QUERY_CHARS {
                invalid!(q => Text::SearchTooLong.get(locale));
            }
            s.clone()
        }
        Some(_) => return Err(invalid_field(locale, "q")),
    };
    Ok(ParsedOptionsRequest {
        form,
        item,
        item_index,
        q,
    })
}

/// `POST {path}/_options/{resource}/{field_path}`: checks access via [`options_access::options_field`]
/// before validating the rest of `OptionsRequest` or invoking the field's `.options_using(..)` callback.
pub(crate) async fn server_options_for<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    field_path: &str,
    request: &Request,
) -> laravel::Result<Response> {
    let locale = panel.locale;
    let raw: Map<String, Value> = request.json().map_err(|_| invalid_field(locale, "body"))?;
    let record_raw = match raw.get("record") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => Some(s.as_str()),
        Some(_) => return Err(invalid_field(locale, "record")),
    };
    let action_raw = match raw.get("action") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => Some(s.as_str()),
        Some(_) => return Err(invalid_field(locale, "action")),
    };
    // Access check runs before any body shape validation or callback invocation.
    let OptionsField { field, record } =
        options_access::options_field::<R>(&user, field_path, record_raw, action_raw).await?;
    let provider = field.options_provider.as_ref().ok_or_else(not_found)?;
    let provider = provider
        .as_provider::<R::User>()
        .ok_or_else(|| laravel::abort_with(500, "Mismatched options_using user type."))?;
    let parsed = parse_options_request(locale, &raw)?;
    let ctx = OptionsContext {
        user,
        locale,
        record,
        form: parsed.form,
        item: parsed.item,
        item_index: parsed.item_index,
        q: parsed.q.clone(),
    };
    let choices = match provider.load(ctx).await {
        Ok(choices) => choices,
        Err(error) => {
            laravel::report(error.context(format!("Tinoleaf options_using `{}` field `{field_path}`", R::SLUG)));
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

pub(crate) async fn server_options<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, field_path)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Response> {
    let user = Arc::new(current_user(&auth).await?);
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    resource.server_options(&panel, user, &field_path, &request).await
}

/// One visible, unlocked `options_using` field with a non-empty submitted value to re-validate on save.
pub(crate) struct PendingOptionCheck {
    pub(crate) path: String,
    pub(crate) provider: ErasedOptionsProvider,
    pub(crate) values: Vec<String>,
    pub(crate) item: Option<Map<String, Value>>,
    pub(crate) item_index: Vec<usize>,
}

/// Extracts non-empty submitted string values of a `Select` or `MultiSelect` field for `options_using`
/// re-validation. Returns an empty vector when the field is null, empty string, or empty array so that
/// `required` rules handle empty submissions.
pub(crate) fn extract_option_values(field: &FieldSpec, value: &Value) -> Vec<String> {
    match &field.schema.kind {
        FieldKind::Select { .. } => match value {
            Value::Null => Vec::new(),
            Value::String(s) if s.is_empty() => Vec::new(),
            Value::String(s) => vec![s.clone()],
            other => vec![text(other)],
        },
        FieldKind::MultiSelect { .. } => match value {
            Value::Null => Vec::new(),
            Value::Array(items) if items.is_empty() => Vec::new(),
            Value::Array(items) => items
                .iter()
                .map(|item| match item {
                    Value::String(s) => s.clone(),
                    Value::Null => String::new(),
                    other => text(other),
                })
                .collect(),
            other => vec![text(other)],
        },
        _ => Vec::new(),
    }
}

/// Re-validates every visible, unlocked `options_using` field with a non-empty submitted value on save
/// (`_records` create/update including both repeater levels, and `_action` custom dialogs).
pub(crate) async fn check_field_options<U: Send + Sync + 'static>(
    locale: Locale,
    user: Arc<U>,
    record: Option<&str>,
    form: &Map<String, Value>,
    checks: &[PendingOptionCheck],
) -> laravel::Result<()> {
    if checks.is_empty() {
        return Ok(());
    }
    let mut errors = InvalidInput::new();
    for check in checks {
        let provider = check
            .provider
            .as_provider::<U>()
            .ok_or_else(|| laravel::abort_with(500, "Mismatched options_using user type."))?;
        let ctx = OptionsContext {
            user: Arc::clone(&user),
            locale,
            record: record.map(str::to_owned),
            form: form.clone(),
            item: check.item.clone(),
            item_index: check.item_index.clone(),
            q: String::new(),
        };
        let choices = match provider.load(ctx).await {
            Ok(choices) => choices,
            Err(error) => {
                laravel::report(error.context(format!("Tinoleaf options_using `{}` on save", check.path)));
                return Err(laravel::abort_with(500, "Could not load field options."));
            }
        };
        let allowed: HashSet<&str> = choices.iter().map(|c| c.value.as_str()).collect();
        if check.values.iter().any(|val| !allowed.contains(val.as_str())) {
            errors.add(check.path.clone(), Text::ChoiceNotAllowed.get(locale));
        }
    }
    if !errors.errors().is_empty() {
        return Err(errors.into());
    }
    Ok(())
}
