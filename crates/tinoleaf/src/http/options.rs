//! `GET {path}/_options/{resource}/{name}?q=&record=&action=`: the first 50 choices of a relationship
//! `select`, a form field, a list filter or a field of a custom action's dialog (`schema/v1/http-contract.md`
//! §4, §5). The caller must be able to use that form (`create`, or `update` of `record`), that list
//! (`view_any`) or that action (`can_run`, on `record` for a single-record action), and must be able to
//! list the related resource; the choices come through its `query(user)`.

use laravel::auth::{Auth, Authenticatable};
use laravel::container::Inject;
use laravel::http::{Json, Request};
use laravel::model::Model;
use laravel::routing::Params;
use laravel::validation::invalid;

use super::records::find;
use super::support::{current_user, fields_and_key, forbidden, not_found, parse_key, text};
use crate::action::{ResolvedAction, resolve_resource_action};
use crate::column::Relation;
use crate::form::Form;
use crate::i18n::Text;
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{Choice, Options};
use crate::search::{self, MAX_QUERY_CHARS, qualified};
use crate::table::Table;

/// Most choices one call returns.
const MAX_CHOICES: u64 = 50;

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
    panel: Inject<Panel<U>>,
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
