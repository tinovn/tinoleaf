//! `_records`: read, create, update and delete one record (`schema/v1/http-contract.md` §4). A record is
//! always loaded through `R::query(user)`, so one outside the user's scope is `404` like a missing one.
//! Permissions are checked before the body is validated: a user who may not write never sees a `422`.

use std::collections::{BTreeMap, HashMap};

use laravel::auth::{Auth, Authenticatable};
use laravel::container::Inject;
use laravel::http::{Created, Json, Request, StatusCode};
use laravel::model::Model;
use laravel::routing::Params;
use serde_json::Value;

use super::support::{current_user, fields_and_key, forbidden, not_found, parse_key, related_titles, text};
use crate::form::Form;
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{ColumnKind, FieldKind, Record, RowCan, Saved};
use crate::table::Table;

/// The record of `R` that `raw` names, among the records the user may see.
pub(crate) async fn find<R: Resource>(user: &R::User, raw: &str) -> laravel::Result<R::Model> {
    let key = parse_key::<<R::Model as Model>::Key>(raw).ok_or_else(not_found)?;
    R::query(user).find(key).await?.ok_or_else(not_found)
}

/// A record the user may view (`view_any` and `view`), with what they may do with it.
pub(crate) async fn viewable<R: Resource>(user: &R::User, raw: &str) -> laravel::Result<(R::Model, RowCan)> {
    let model = find::<R>(user, raw).await?;
    if !(R::can_view_any(user) && R::can_view(user, &model)) {
        return Err(forbidden());
    }
    let can = RowCan {
        update: R::can_update(user, &model),
        delete: R::can_delete(user, &model),
    };
    Ok((model, can))
}

/// A record's title: the value of the table's first column when it is a text column of the model,
/// else the resource label and the key (`Sản phẩm 12`).
pub(crate) fn title<R: Resource>(model: &R::Model) -> laravel::Result<String> {
    let (fields, key) = fields_and_key(model, <R::Model as Model>::META.key.name())?;
    let table = R::table(Table::new()).into_spec();
    let first = table
        .columns
        .first()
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
    for field in &form.fields {
        let name = field.schema.name.as_str();
        let mut value = fields.get(name).cloned().unwrap_or(Value::Null);
        if matches!(field.schema.kind, FieldKind::Select { .. }) && !value.is_null() {
            value = Value::String(text(&value));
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
    Ok(Record { key, data, labels, can })
}

/// Titles of the records of `R` whose keys are `keys`, among those the user may see, by key.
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
    for model in R::query(user).find_many(keys).await? {
        let (fields, key) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
        titles.insert(key, fields.get(title).cloned().unwrap_or(Value::Null));
    }
    Ok(titles)
}

pub(crate) async fn store<R: Resource>(user: &R::User, request: &Request) -> laravel::Result<Saved> {
    if !R::can_create(user) {
        return Err(forbidden());
    }
    let input: R::CreateInput = request.validate().await?;
    let model = R::create(input).await?;
    let (_, key) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
    Ok(Saved { key })
}

pub(crate) async fn update<R: Resource>(user: &R::User, raw: &str, request: &Request) -> laravel::Result<Saved> {
    let model = find::<R>(user, raw).await?;
    if !R::can_update(user, &model) {
        return Err(forbidden());
    }
    let input: R::UpdateInput = request.validate().await?;
    let model = R::update(model, input).await?;
    let (_, key) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
    Ok(Saved { key })
}

pub(crate) async fn destroy<R: Resource>(user: &R::User, raw: &str) -> laravel::Result<()> {
    let model = find::<R>(user, raw).await?;
    if !R::can_delete(user, &model) {
        return Err(forbidden());
    }
    R::delete(model).await
}

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Inject<Panel<U>>,
    Params((slug, key)): Params<(String, String)>,
) -> laravel::Result<Json<Record>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    Ok(Json(resource.record(&panel, &user, &key).await?))
}

pub(crate) async fn create<U: Authenticatable>(
    auth: Auth<U>,
    panel: Inject<Panel<U>>,
    Params(slug): Params<String>,
    request: Request,
) -> laravel::Result<Created<Saved>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    Ok(Created(resource.store(&user, &request).await?))
}

pub(crate) async fn edit<U: Authenticatable>(
    auth: Auth<U>,
    panel: Inject<Panel<U>>,
    Params((slug, key)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Json<Saved>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    Ok(Json(resource.update(&user, &key, &request).await?))
}

pub(crate) async fn delete<U: Authenticatable>(
    auth: Auth<U>,
    panel: Inject<Panel<U>>,
    Params((slug, key)): Params<(String, String)>,
) -> laravel::Result<StatusCode> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    resource.destroy(&user, &key).await?;
    Ok(StatusCode::NO_CONTENT)
}
