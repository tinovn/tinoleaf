//! `GET {path}/_rows/{resource}`: one page of rows (`schema/v1/http-contract.md` §4, §5). Every value the
//! request names (sort column, filter, search) must be declared on the table; values are always bound.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use laravel::auth::{Auth, Authenticatable};
use laravel::container::Inject;
use laravel::db::col;
use laravel::http::{Json, Request};
use laravel::model::Model;
use laravel::routing::Params;
use laravel::validation::invalid;
use serde_json::{Map, Value};

use super::support::{current_user, fields_and_key, forbidden, not_found, related_titles, text};
use crate::i18n::Text;
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{ColumnKind, Row, RowCan, SortDirection};
use crate::search::{self, MAX_QUERY_CHARS};
use crate::table::Table;

#[laravel::query]
pub(crate) struct RowsQuery {
    pub sort: Option<String>,
    pub dir: Option<String>,
    #[default]
    pub q: String,
    pub per_page: Option<u64>,
    #[default]
    pub filter: BTreeMap<String, String>,
}

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Inject<Panel<U>>,
    Params(slug): Params<String>,
    request: Request,
) -> laravel::Result<Json<Value>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let query: RowsQuery = request.query().await?;
    Ok(Json(resource.rows(&panel, &user, query).await?))
}

/// The page size the request asks for when allowed, else the table's (default 25).
pub(crate) fn page_size(requested: Option<u64>, table: Option<u32>) -> u64 {
    match requested {
        Some(size @ (10 | 25 | 50 | 100)) => size,
        _ => table.map_or(25, u64::from),
    }
}

pub(crate) async fn rows<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    query: RowsQuery,
) -> laravel::Result<Value> {
    if !R::can_view_any(user) {
        return Err(forbidden());
    }
    let locale = panel.locale;
    let table = R::table(Table::new()).into_spec();
    let key = <R::Model as Model>::META.key.name();
    let mut builder = R::query(user);

    if query.q.chars().count() > MAX_QUERY_CHARS {
        invalid!(q => Text::SearchTooLong.get(locale));
    }
    let searchable: Vec<&'static str> = table
        .columns
        .iter()
        .filter(|c| c.schema.searchable && c.relation.is_none())
        .map(|c| c.source)
        .collect();
    if let Some(condition) = search::condition(&searchable, &query.q, search::folds_marks()?) {
        builder = builder.filter(condition);
    }

    for (name, raw) in query.filter.iter().filter(|(_, raw)| !raw.is_empty()) {
        let condition = table
            .filters
            .iter()
            .find(|filter| filter.schema.name == *name)
            .and_then(|filter| (filter.condition)(filter.column, raw));
        let Some(condition) = condition else {
            invalid!(format!("filter.{name}") => Text::UnknownFilter.get(locale));
        };
        builder = builder.filter(condition);
    }

    let direction = match query.dir.as_deref() {
        None | Some("asc") => SortDirection::Asc,
        Some("desc") => SortDirection::Desc,
        Some(_) => invalid!(dir => Text::UnknownDirection.get(locale)),
    };
    let (sort, direction) = match &query.sort {
        Some(name) => {
            let column = table
                .columns
                .iter()
                .find(|c| c.schema.sortable && c.relation.is_none() && c.schema.name == *name);
            let Some(column) = column else {
                invalid!(sort => Text::UnknownSort.get(locale));
            };
            (column.source, direction)
        }
        None => match &table.schema.default_sort {
            Some(sort) => (
                table
                    .columns
                    .iter()
                    .find(|c| c.schema.name == sort.column)
                    .map_or(key, |c| c.source),
                sort.direction,
            ),
            None => (key, SortDirection::Desc),
        },
    };
    builder = builder.order_by(match direction {
        SortDirection::Asc => col(sort).asc(),
        SortDirection::Desc => col(sort).desc(),
    });

    let page = builder
        .paginate(page_size(query.per_page, table.schema.per_page))
        .await?;
    let mut rows = Vec::with_capacity(page.items().len());
    for model in page.items() {
        let (fields, key) = fields_and_key(model, key)?;
        rows.push((
            fields,
            key,
            RowCan {
                update: R::can_update(user, model),
                delete: R::can_delete(user, model),
            },
        ));
    }

    // Titles of related records, one query per relationship column.
    let mut related: HashMap<&'static str, HashMap<String, Value>> = HashMap::new();
    for relation in table.columns.iter().filter_map(|c| c.relation.as_ref()) {
        let keys: BTreeSet<String> = rows
            .iter()
            .filter_map(|(fields, _, _)| fields.get(relation.foreign_key))
            .filter(|value| !value.is_null())
            .map(text)
            .collect();
        related.insert(
            relation.foreign_key,
            related_titles(panel, user, relation, keys.into_iter().collect()).await?,
        );
    }

    let rows: Vec<Row> = rows
        .into_iter()
        .map(|(fields, key, can)| {
            let mut values = Map::new();
            for column in &table.columns {
                let value = match &column.relation {
                    Some(relation) => fields
                        .get(relation.foreign_key)
                        .and_then(|fk| related.get(relation.foreign_key)?.get(&text(fk)))
                        .cloned()
                        .unwrap_or(Value::Null),
                    None => fields.get(column.source).cloned().unwrap_or(Value::Null),
                };
                values.insert(column.schema.name.clone(), value);
                if let ColumnKind::Text {
                    description: Some(description),
                    ..
                } = &column.schema.kind
                {
                    values.insert(
                        description.clone(),
                        fields.get(description).cloned().unwrap_or(Value::Null),
                    );
                }
            }
            Row { key, can, values }
        })
        .collect();
    let mut rows = rows.into_iter();
    let page = page.map(|_| rows.next().expect("one row for each model of the page"));
    Ok(serde_json::to_value(page)?)
}

#[cfg(test)]
mod tests;
