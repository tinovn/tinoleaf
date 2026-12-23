//! Pieces every endpoint shares: the signed-in user, errors, record keys, related titles.

use std::collections::HashMap;
use std::fmt::Display;

use laravel::auth::{Auth, Authenticatable};
use laravel::db::Builder;
use laravel::model::Model;
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};

use crate::column::Relation;
use crate::panel::Panel;
use crate::resource::Resource;

pub(crate) async fn current_user<U: Authenticatable>(auth: &Auth<U>) -> laravel::Result<U> {
    auth.user()
        .await?
        .ok_or_else(|| laravel::abort_with(401, "Unauthenticated."))
}

pub(crate) fn not_found() -> laravel::Error {
    laravel::abort_with(404, "Not Found")
}

pub(crate) fn forbidden() -> laravel::Error {
    laravel::abort_with(403, "This action is unauthorized.")
}

/// A record key from a URL or a body, read as the model's key type. Only the exact text of a key is
/// accepted (`"12"`, not `"012"` or `"12.0"`), so one record has one URL.
pub(crate) fn parse_key<K: DeserializeOwned + Display>(raw: &str) -> Option<K> {
    let key = serde_json::from_value::<K>(Value::String(raw.to_owned()))
        .or_else(|_| serde_json::from_str::<K>(raw))
        .ok()?;
    (key.to_string() == raw).then_some(key)
}

/// A model as JSON fields, and its key as text (keys are always text in schema v1).
pub(crate) fn fields_and_key<M: Serialize>(
    model: &M,
    key_column: &str,
) -> laravel::Result<(Map<String, Value>, String)> {
    let Value::Object(fields) = serde_json::to_value(model)? else {
        return Err(laravel::abort_with(500, "a model must serialize to a JSON object"));
    };
    let key = fields.get(key_column).map(text).unwrap_or_default();
    Ok((fields, key))
}

/// A JSON scalar as text: `12` → `"12"`, `"ab"` → `"ab"`.
pub(crate) fn text(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

/// Titles of the related records whose keys are `keys`, read through the related resource: its
/// `query(user)` limits the records and a user without its `view_any` gets no title at all.
pub(crate) async fn related_titles<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    relation: &Relation,
    keys: Vec<String>,
) -> laravel::Result<HashMap<String, Value>> {
    let Some(related) = panel.resources().find(|resource| resource.model().0 == relation.model) else {
        return Ok(HashMap::new());
    };
    if keys.is_empty() || !related.can_view_any(user) {
        return Ok(HashMap::new());
    }
    related.titles(user, relation.title, keys).await
}

/// Runs `work` in a transaction on the connection of `M` (not always the default one), so its writes roll
/// back together when it fails.
pub(crate) async fn transaction<M: Model, T>(work: impl AsyncFnOnce() -> laravel::Result<T>) -> laravel::Result<T> {
    let connection = match M::META.connection {
        Some(name) => laravel::db::connection(name)?,
        None => laravel::db::default_connection()?,
    };
    connection.transaction(async move |_| work().await).await
}

/// Runs `work`, the part of a request that calls the write functions of `R` or an action handler: in one
/// [`transaction`], or with no transaction open when [`Resource::TRANSACTIONAL`] is `false`.
pub(crate) async fn writing<R: Resource, T>(work: impl AsyncFnOnce() -> laravel::Result<T>) -> laravel::Result<T> {
    if R::TRANSACTIONAL {
        transaction::<R::Model, T>(work).await
    } else {
        work().await
    }
}

/// `query`, locking the rows it reads until the transaction ends. Without a transaction there is nothing to
/// hold a lock, so `query` is returned as it is.
pub(crate) fn locked<R: Resource>(query: Builder<R::Model>) -> Builder<R::Model> {
    if R::TRANSACTIONAL {
        query.lock_for_update()
    } else {
        query
    }
}

#[cfg(test)]
mod tests {
    use super::parse_key;

    #[test]
    fn keys_are_read_exactly() {
        assert_eq!(parse_key::<u64>("12"), Some(12));
        assert_eq!(parse_key::<u64>("012"), None);
        assert_eq!(parse_key::<u64>("12.0"), None);
        assert_eq!(parse_key::<u64>("abc"), None);
        assert_eq!(parse_key::<String>("a1b2"), Some("a1b2".to_owned()));
    }
}
