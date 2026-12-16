//! Who may save a new row order, and over which records (`_reorder` on a table or a `has_many` relation).
//!
//! A new order rewrites the order column of every record in scope, so the request has to name all of them,
//! and the user has to be allowed to update each one.

use std::collections::{BTreeSet, HashMap};

use laravel::db::Builder;
use laravel::model::Model;
use laravel::validation::invalid;

use super::support::{fields_and_key, forbidden};
use super::trash;
use crate::resource::Resource;
use crate::schema::Locale;

/// Most records one `_reorder` orders.
pub(crate) const REORDER_MAX: usize = 200;

/// The records of a reorderable table, in the order `keys` gives them. Checks `can_view_any` first.
pub(crate) async fn table_order<R: Resource>(
    locale: Locale,
    user: &R::User,
    keys: &[String],
) -> laravel::Result<Vec<R::Model>> {
    if !R::can_view_any(user) {
        return Err(forbidden());
    }
    ordered_records::<R>(locale, user, trash::live::<R>(user), keys).await
}

/// The records of `scope`, in the order `keys` gives them, once the user may reorder them:
/// - `keys` holds 1 to 200 keys, none twice (`422` otherwise);
/// - `scope` holds at most 200 records (`422`), and the user may update every one of them (`403`);
/// - `keys` names exactly the records of `scope` (`422`: the list changed since the page was loaded).
///
/// `scope` is `trash::live::<R>(user)`, narrowed to the parent's children for a relation; the caller has
/// already checked the user may see the table, or update the parent.
pub(crate) async fn ordered_records<R: Resource>(
    locale: Locale,
    user: &R::User,
    scope: Builder<R::Model>,
    keys: &[String],
) -> laravel::Result<Vec<R::Model>> {
    let distinct: BTreeSet<&str> = keys.iter().map(String::as_str).collect();
    if keys.is_empty() || keys.len() > REORDER_MAX || distinct.len() != keys.len() {
        invalid!(keys => keys_text(locale));
    }

    let records = scope.limit(REORDER_MAX as u64 + 1).get().await?;
    if records.len() > REORDER_MAX {
        invalid!(keys => too_many_text(locale));
    }
    if records.iter().any(|record| !R::can_update(user, record)) {
        return Err(forbidden());
    }

    let key_column = <R::Model as Model>::META.key.name();
    let mut by_key: HashMap<String, R::Model> = HashMap::with_capacity(records.len());
    for record in records {
        let (_, key) = fields_and_key(&record, key_column)?;
        by_key.insert(key, record);
    }
    if by_key.len() != keys.len() || !keys.iter().all(|key| by_key.contains_key(key)) {
        invalid!(keys => changed_text(locale));
    }
    Ok(keys.iter().filter_map(|key| by_key.remove(key)).collect())
}

fn keys_text(locale: Locale) -> &'static str {
    match locale {
        Locale::Vi => "Danh sách thứ tự phải có từ 1 đến 200 dòng, không dòng nào lặp lại.",
        Locale::En => "The order must list 1 to 200 rows, none twice.",
    }
}

fn too_many_text(locale: Locale) -> &'static str {
    match locale {
        Locale::Vi => "Danh sách quá 200 dòng nên không đổi thứ tự được.",
        Locale::En => "The list has more than 200 rows, so it cannot be reordered.",
    }
}

fn changed_text(locale: Locale) -> &'static str {
    match locale {
        Locale::Vi => "Danh sách đã thay đổi, hãy tải lại trang.",
        Locale::En => "The list has changed; reload the page.",
    }
}
