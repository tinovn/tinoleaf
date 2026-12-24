//! `GET {path}/_rows/{resource}`: one page of rows (`schema/v1/http-contract.md` §4, §5). Every value the
//! request names (sort column, filter, search) must be declared on the table; values are always bound.

use std::any::TypeId;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use laravel::auth::{Auth, Authenticatable};
use laravel::db::{self, Builder, FromRow, Row as DbRow, Selection, col};
use laravel::http::{Json, Request};
use laravel::model::Model;
use laravel::numeric::Decimal;
use laravel::pagination::Paginator;
use laravel::routing::Params;
use laravel::validation::invalid;
use serde_json::{Map, Number, Value};
use std::sync::Arc;

use super::record_title::{browser_names_rows, record_titles};
use super::support::{current_user, fields_and_key, forbidden, not_found, related_titles, text};
use super::{cell_edit, trash, uploads};
use crate::column::{ColumnSpec, Relation};
use crate::commands::sensitive_fields;
use crate::form::{Form, FormSpec};
use crate::i18n::Text;
use crate::link_url::{checked_optional_url, checked_scoped_url};
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{ColumnKind, ColumnSummaryValue, Row, RowAction, RowCan, Sort, SortDirection, SummaryKind};
use crate::search::{self, MAX_QUERY_CHARS, qualified};
use crate::table::{TabSpec, Table, TableSpec};

#[laravel::query]
pub(crate) struct RowsQuery {
    pub sort: Option<String>,
    pub dir: Option<String>,
    #[default]
    pub q: String,
    pub per_page: Option<u64>,
    /// Any JSON value, so that one blank or odd entry (the framework turns `filter[x]=` into null) does
    /// not drop the whole map: a blank one is skipped, a non-text one is `422`.
    #[default]
    pub filter: BTreeMap<String, Value>,
    /// Soft deletes: blank or `without` hides the records in the trash, `with` shows them too, `only`
    /// shows only them.
    pub trashed: Option<String>,
    /// Sentence-based advanced filter query (`FilterQuery` JSON string, `<= 2048` bytes).
    pub rules: Option<Value>,
    /// Developer-defined preset tab slug (`?tab=<slug>`, schema/v1 1.16).
    pub tab: Option<String>,
}

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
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
    let mut table = R::table(Table::new()).into_spec();
    let form = R::form(Form::new()).into_spec();
    table.resolve_editable_columns(&form);
    rows_of_inner::<R>(panel, user, query, table, Some(&form), false, R::query(user)).await
}

/// One page of `builder` (a narrowing of `R::query(user)`) as rows of `table`: `_rows`, and the rows of a
/// relation manager, whose table is its own.
pub(crate) async fn rows_of<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    query: RowsQuery,
    table: TableSpec,
    builder: Builder<R::Model>,
) -> laravel::Result<Value> {
    rows_of_inner::<R>(panel, user, query, table, None, false, builder).await
}

/// One page of `builder` for a relation manager; emits `_version` on updatable rows when `has_edit_form`
/// is true and `R::CONFLICT_CHECK` is enabled.
pub(crate) async fn rows_of_relation<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    query: RowsQuery,
    table: TableSpec,
    has_edit_form: bool,
    builder: Builder<R::Model>,
) -> laravel::Result<Value> {
    rows_of_inner::<R>(panel, user, query, table, None, has_edit_form, builder).await
}

async fn rows_of_inner<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    query: RowsQuery,
    table: TableSpec,
    editable_form: Option<&FormSpec>,
    emit_version_on_update: bool,
    builder: Builder<R::Model>,
) -> laravel::Result<Value> {
    let builder = filtered::<R>(panel, user, &query, &table, builder)?;
    let per_page = page_size(query.per_page, table.schema.per_page);
    let (page, summaries) = page_with_summaries::<R>(&builder, per_page, &table.columns).await?;
    let rows = project_inner::<R>(
        panel,
        user,
        &table.columns,
        editable_form,
        emit_version_on_update,
        table.schema.quick_view,
        page.items(),
        true,
    )
    .await?;
    let mut rows = rows;
    name_rows::<R>(panel, user, &table, page.items(), &mut rows).await?;
    let mut rows = rows.into_iter();
    let page = page.map(|_| rows.next().expect("one row for each model of the page"));
    let mut payload = serde_json::to_value(page)?;
    if !summaries.is_empty()
        && let Value::Object(ref mut obj) = payload
    {
        obj.insert("summaries".to_owned(), serde_json::to_value(summaries)?);
    }
    Ok(payload)
}

/// How many rows a relation's table shows when it opens: in sight, out of the trash, within its default filters.
pub(crate) async fn count_of<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    table: &TableSpec,
    builder: Builder<R::Model>,
) -> laravel::Result<u64> {
    let query = RowsQuery {
        sort: None,
        dir: None,
        q: String::new(),
        per_page: None,
        filter: table
            .filters
            .iter()
            .filter_map(|filter| Some((filter.schema.name.clone(), filter.schema.kind.default_value()?.into())))
            .collect(),
        trashed: None,
        rules: None,
        tab: None,
    };
    filtered::<R>(panel, user, &query, table, builder)?
        .unordered()
        .count()
        .await
}

/// Gives each row its record's name, unless the first column of `table` already says it.
pub(crate) async fn name_rows<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    table: &TableSpec,
    models: &[R::Model],
    rows: &mut [Row],
) -> laravel::Result<()> {
    if browser_names_rows::<R>(table, rows) {
        return Ok(());
    }
    for (row, title) in rows.iter_mut().zip(record_titles::<R>(panel, user, models).await?) {
        row.title = Some(title);
    }
    Ok(())
}

struct SummaryRow(Vec<Option<Number>>);

impl FromRow for SummaryRow {
    fn from_row(row: &DbRow) -> laravel::Result<Self> {
        let mut out = Vec::with_capacity(row.len());
        for idx in 0..row.len() {
            out.push(decode_summary_number(row, idx)?);
        }
        Ok(Self(out))
    }
}

fn f64_to_json_number(value: f64) -> Option<Number> {
    if !value.is_finite() {
        return None;
    }
    const MAX_SAFE_INT: f64 = 9_007_199_254_740_991.0;
    if value.fract() == 0.0 && (-MAX_SAFE_INT..=MAX_SAFE_INT).contains(&value) {
        return Some(Number::from(value as i64));
    }
    Number::from_f64(value)
}

fn decode_summary_number(row: &DbRow, idx: usize) -> laravel::Result<Option<Number>> {
    if let Ok(opt) = row.try_get::<Option<i64>>(idx) {
        return Ok(opt.map(Number::from));
    }
    if let Ok(opt) = row.try_get::<Option<u64>>(idx) {
        return Ok(opt.map(Number::from));
    }
    if let Ok(opt) = row.try_get::<Option<Decimal>>(idx) {
        return Ok(match opt {
            None => None,
            Some(dec) => {
                let text = dec.to_string();
                if let Ok(int_val) = text.parse::<i64>() {
                    Some(Number::from(int_val))
                } else {
                    text.parse::<f64>().ok().and_then(f64_to_json_number)
                }
            }
        });
    }
    let opt = row.try_get::<Option<f64>>(idx)?;
    Ok(opt.and_then(f64_to_json_number))
}

/// The page of `builder` the request asks for, and the totals of every row it matches, read side by side. Inside a
/// transaction, or with a single connection, the second waits for the first.
pub(crate) async fn page_with_summaries<R: Resource>(
    builder: &Builder<R::Model>,
    per_page: u64,
    columns: &[ColumnSpec],
) -> laravel::Result<(Paginator<R::Model>, BTreeMap<String, ColumnSummaryValue>)> {
    let (page, summaries) = tokio::join!(
        builder.paginate(per_page).into_future(),
        compute_summaries::<R>(builder, columns)
    );
    let (page, mut summaries) = (page?, summaries?);
    if page.total() == 0 {
        summaries.clear();
    }
    // A column the model does not serialize has no total either.
    if let Some(model) = page.items().first().filter(|_| !summaries.is_empty()) {
        let (fields, _) = fields_and_key(model, <R::Model as Model>::META.key.name())?;
        summaries.retain(|name, _| {
            let column = columns.iter().find(|column| column.schema.name == *name);
            column.is_some_and(|column| fields.contains_key(column.source))
        });
    }
    Ok((page, summaries))
}

/// Computes `Rows.summaries` in a single bound aggregate SQL query over `builder` (before pagination,
/// stripped of `ORDER BY`). Only server-declared, non-sensitive numeric/money columns are aggregated.
async fn compute_summaries<R: Resource>(
    builder: &Builder<R::Model>,
    columns: &[ColumnSpec],
) -> laravel::Result<BTreeMap<String, ColumnSummaryValue>> {
    let key_name = <R::Model as Model>::META.key.name();
    let is_user_model = TypeId::of::<R::Model>() == TypeId::of::<R::User>();

    let mut slots: Vec<(&str, SummaryKind)> = Vec::new();
    let mut selections: Vec<Selection> = Vec::new();

    for column in columns {
        let summaries = column.schema.summaries();
        if summaries.is_empty() {
            continue;
        }
        if !matches!(column.schema.kind, ColumnKind::Number { .. } | ColumnKind::Money { .. }) {
            continue;
        }
        if column.relation.is_some() || !crate::search::sql::plain_identifier(column.source) {
            continue;
        }
        if column.source == key_name || column.source.ends_with("_id") {
            continue;
        }
        if sensitive_fields::reason(column.source, false, column.source == key_name, is_user_model).is_some() {
            continue;
        }
        for &kind in summaries {
            let alias = format!("s{}", slots.len());
            let expr = col(format!("_tl_sum.{}", column.source));
            let agg = match kind {
                SummaryKind::Sum => expr.sum(),
                SummaryKind::Avg => expr.avg(),
                SummaryKind::Min => expr.min(),
                SummaryKind::Max => expr.max(),
            };
            selections.push(agg.alias(alias));
            slots.push((column.schema.name.as_str(), kind));
        }
    }

    if selections.is_empty() {
        return Ok(BTreeMap::new());
    }

    let source = db::sub(builder.clone().unordered(), "_tl_sum");
    let agg_query = Builder::<()>::new(builder.on.clone(), source).select(selections);
    let Some(SummaryRow(values)) = agg_query.first::<SummaryRow>().await? else {
        return Ok(BTreeMap::new());
    };

    let mut grouped: BTreeMap<String, ColumnSummaryValue> = BTreeMap::new();
    for ((col_name, kind), val) in slots.into_iter().zip(values) {
        let Some(num) = val else {
            continue;
        };
        let entry = grouped.entry(col_name.to_owned()).or_default();
        match kind {
            SummaryKind::Sum => entry.sum = Some(num),
            SummaryKind::Avg => entry.avg = Some(num),
            SummaryKind::Min => entry.min = Some(num),
            SummaryKind::Max => entry.max = Some(num),
        }
    }
    grouped.retain(|_, v| !v.is_empty());
    Ok(grouped)
}

enum SortTarget<'a> {
    Plain(&'static str),
    Relation(&'a Relation),
}

/// The order of the rows, and the name a reader knows its column by.
struct AppliedSort<'a> {
    name: &'a str,
    target: SortTarget<'a>,
    direction: SortDirection,
}

impl<'a> AppliedSort<'a> {
    fn plain(column: &'static str, direction: SortDirection) -> Self {
        Self {
            name: column,
            target: SortTarget::Plain(column),
            direction,
        }
    }
}

/// The tab `slug` names, else the table's default one; `None` for an unknown slug or a table without tabs.
pub(crate) fn open_tab<'a>(table: &'a TableSpec, slug: Option<&str>) -> Option<&'a TabSpec> {
    let slug = slug
        .filter(|slug| !slug.is_empty())
        .or(table.schema.default_tab.as_deref())?;
    table.tabs.iter().find(|tab| tab.schema.slug == slug)
}

pub(crate) fn find_sortable_column<'a>(table: &'a TableSpec, name: &str) -> Option<&'a ColumnSpec> {
    table
        .columns
        .iter()
        .find(|c| c.schema.sortable && c.schema.name == name)
        .or_else(|| {
            table
                .columns
                .iter()
                .find(|c| c.schema.sortable && c.relation.is_some() && c.source == name)
        })
}

/// The order until the user sorts: the open tab's own, else the reorder column, else the table's, else by
/// key, newest first. A default on a relationship the user may not list is passed over.
fn default_sort<'a, U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    table: &'a TableSpec,
    tab: Option<&'a TabSpec>,
    key: &'static str,
) -> AppliedSort<'a> {
    let declared = |source: Option<&'static str>, sort: Option<&'a Sort>| {
        let (source, sort) = (source?, sort?);
        let related = table.columns.iter().find(|c| {
            c.schema.sortable && c.relation.is_some() && (c.source == source || c.schema.name == sort.column)
        });
        let target = match related.and_then(|column| column.relation.as_ref()) {
            Some(relation) if relation.target_can_view_any(panel, user) => SortTarget::Relation(relation),
            Some(_) => return None,
            None => SortTarget::Plain(source),
        };
        Some(AppliedSort {
            name: &sort.column,
            target,
            direction: sort.direction,
        })
    };
    tab.and_then(|tab| declared(tab.default_sort_column, tab.schema.default_sort.as_ref()))
        .or_else(|| {
            let reorder = table.reorder.as_ref()?;
            Some(AppliedSort::plain(reorder.column, SortDirection::Asc))
        })
        .or_else(|| declared(table.default_sort_column, table.schema.default_sort.as_ref()))
        .unwrap_or_else(|| AppliedSort::plain(key, SortDirection::Desc))
}

/// The order `query` asks for (`422` on an unknown column or direction), else the default one.
fn resolve_sort<'a, U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    query: &RowsQuery,
    table: &'a TableSpec,
    key: &'static str,
) -> laravel::Result<AppliedSort<'a>> {
    let locale = panel.locale;
    let direction = match query.dir.as_deref() {
        None | Some("asc") => SortDirection::Asc,
        Some("desc") => SortDirection::Desc,
        Some(_) => invalid!(dir => Text::UnknownDirection.get(locale)),
    };
    let default = || default_sort(panel, user, table, open_tab(table, query.tab.as_deref()), key);
    let Some(name) = &query.sort else {
        return Ok(default());
    };
    let Some(column) = find_sortable_column(table, name) else {
        invalid!(sort => Text::UnknownSort.get(locale));
    };
    let target = match &column.relation {
        Some(relation) if relation.target_can_view_any(panel, user) => SortTarget::Relation(relation),
        Some(_) => return Ok(default()),
        None => SortTarget::Plain(column.source),
    };
    Ok(AppliedSort {
        name: &column.schema.name,
        target,
        direction,
    })
}

/// The order [`filtered`] gives the rows, by the column's name.
pub(crate) fn applied_sort<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    query: &RowsQuery,
    table: &TableSpec,
) -> laravel::Result<Sort> {
    let sort = resolve_sort(panel, user, query, table, <R::Model as Model>::META.key.name())?;
    Ok(Sort {
        column: sort.name.to_owned(),
        direction: sort.direction,
    })
}

/// `builder` narrowed by the trash state, search and filters `query` names on `table`, in the order it asks
/// for: what `_rows` pages through and `_export` writes out.
pub(crate) fn filtered<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    query: &RowsQuery,
    table: &TableSpec,
    mut builder: Builder<R::Model>,
) -> laravel::Result<Builder<R::Model>> {
    let locale = panel.locale;
    let key = <R::Model as Model>::META.key.name();
    let model_table = <R::Model as Model>::META.table;
    let column = |name: &str| col(qualified(model_table, name));
    match (query.trashed.as_deref().unwrap_or_default(), R::soft_delete_column()) {
        ("" | "without", Some(deleted_at)) => builder = builder.filter(deleted_at.is_null()),
        ("" | "without", None) | ("with", Some(_)) => {}
        ("only", Some(deleted_at)) => builder = builder.filter(deleted_at.is_not_null()),
        _ => invalid!(trashed => Text::UnknownTrashed.get(locale)),
    }

    match open_tab(table, query.tab.as_deref()) {
        Some(tab) if !tab.schema.is_all => builder = tab.apply::<R::Model, R::User>(builder, user),
        Some(_) => {}
        None if query.tab.as_deref().is_some_and(|slug| !slug.is_empty()) => {
            invalid!(tab => Text::UnknownTab.get(locale));
        }
        None => {}
    }

    if query.q.chars().count() > MAX_QUERY_CHARS {
        invalid!(q => Text::SearchTooLong.get(locale));
    }
    let q = query.q.trim();
    if !q.is_empty()
        && let Some(search) = &table.search
    {
        builder = search.apply(builder, q)?;
    } else if !q.is_empty() {
        let mut conditions = Vec::new();
        let searchable: Vec<&'static str> = table
            .columns
            .iter()
            .filter(|c| c.schema.searchable && c.relation.is_none())
            .map(|c| c.source)
            .collect();
        if let Some(condition) = search::condition::<R::Model>(&searchable, q)? {
            conditions.push(condition);
        }
        for column_spec in &table.columns {
            if !column_spec.schema.searchable {
                continue;
            }
            if let Some(relation) = &column_spec.relation
                && let Some(condition) = relation.search_condition(panel, user, model_table, q)?
            {
                conditions.push(condition);
            }
        }
        if let Some(combined) = conditions.into_iter().reduce(|any, next| any | next) {
            builder = builder.filter(combined);
        }
    }

    for (name, value) in &query.filter {
        match crate::filter::query::evaluate_table_filter(&table.filters, model_table, &panel.timezone, name, value) {
            Ok(Some(condition)) => builder = builder.filter(condition),
            Ok(None) => {}
            Err(()) => invalid!(format!("filter.{name}") => Text::UnknownFilter.get(locale)),
        }
    }

    match crate::filter::query::evaluate_rules::<R::Model, R::User>(panel, user, table, query.rules.as_ref())? {
        Ok(Some(condition)) => builder = builder.filter(condition),
        Ok(None) => {}
        Err(()) => invalid!(rules => Text::InvalidFilterRules.get(locale)),
    }

    let AppliedSort { target, direction, .. } = resolve_sort(panel, user, query, table, key)?;
    match target {
        SortTarget::Plain(sort) => {
            // PostgreSQL counts NULL as the largest value: say where it goes, so that empty cells come last as on the
            // other databases. Only for a column that may be NULL, because the order then needs an index of its own.
            if direction == SortDirection::Desc
                && sort != key
                && table.sorts_nulls(sort)
                && let Some(order) = search::sql::desc_nulls_last(
                    search::connection_driver(<R::Model as Model>::META.connection)?,
                    model_table,
                    sort,
                    key,
                )
            {
                return Ok(builder.order_by(order.desc()));
            }
            let order = |name: &str| match direction {
                SortDirection::Asc => column(name).asc(),
                SortDirection::Desc => column(name).desc(),
            };
            builder = builder.order_by(order(sort));
            if sort != key {
                // A tie-breaker, so that equal values keep one order from page to page.
                builder = builder.order_by(order(key));
            }
        }
        SortTarget::Relation(relation) => {
            let (joined, title) = relation.join_title(panel, user, builder)?;
            builder = match title {
                Some(title) => joined
                    .order_by(db::expr(title.clone().is_null()).asc())
                    .order_by(match direction {
                        SortDirection::Asc => title.asc(),
                        SortDirection::Desc => title.desc(),
                    })
                    .order_by(column(key).asc()),
                None => joined.order_by(column(key).desc()),
            };
        }
    }
    Ok(builder)
}

/// Models as rows: only the declared columns (and the `description` keys of text columns), `_key`, and
/// `_can` for the user. Related titles come through the related resource, one query per relationship
/// column. `_rows` and table widgets share it.
pub(crate) async fn project<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    columns: &[ColumnSpec],
    models: &[R::Model],
) -> laravel::Result<Vec<Row>> {
    project_inner::<R>(panel, user, columns, None, false, false, models, true).await
}

pub(crate) async fn project_with_mask<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    columns: &[ColumnSpec],
    models: &[R::Model],
    apply_mask: bool,
) -> laravel::Result<Vec<Row>> {
    project_inner::<R>(panel, user, columns, None, false, false, models, apply_mask).await
}

#[allow(clippy::too_many_arguments)]
async fn project_inner<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    columns: &[ColumnSpec],
    editable_form: Option<&FormSpec>,
    emit_version_on_update: bool,
    quick_view: bool,
    models: &[R::Model],
    apply_mask: bool,
) -> laravel::Result<Vec<Row>> {
    let key = <R::Model as Model>::META.key.name();
    // `_can.view` when the table offers the view action or quick-view drawer: asked of the policy for each row;
    // and `_can.actions` for each custom row action, by its `can_run`.
    let table = R::table(Table::new()).into_spec();
    let has_view = table.schema.actions.contains(&RowAction::View) || quick_view;
    let row_actions = table.row_actions::<R::Model, R::User>();
    let mut warned_action_urls: HashSet<&str> = HashSet::new();
    let mut rows = Vec::with_capacity(models.len());
    for model in models {
        let (fields, key) = fields_and_key(model, key)?;
        let mut can = RowCan {
            view: has_view && R::can_view(user, model),
            update: R::can_update(user, model),
            delete: R::can_delete(user, model),
            restore: false,
            force_delete: false,
            trashed: false,
            actions: BTreeMap::new(),
            editable_columns: Vec::new(),
        };
        trash::fill_can::<R>(&mut can, user, model, &table.schema.actions);
        let mut action_urls = BTreeMap::new();
        if can.trashed {
            // Custom actions and delete take only records outside the trash.
            can.delete = false;
            for action in &row_actions {
                can.actions.insert(action.name().to_owned(), false);
            }
        } else {
            for action in &row_actions {
                let allowed = action.can_run(user, model);
                if action.is_link() {
                    let url = if allowed {
                        checked_optional_url(
                            action.resolve_url(model),
                            "action",
                            action.name(),
                            &mut warned_action_urls,
                        )
                    } else {
                        None
                    };
                    if let Some(url) = url {
                        can.actions.insert(action.name().to_owned(), true);
                        action_urls.insert(action.name().to_owned(), url);
                    } else {
                        can.actions.insert(action.name().to_owned(), false);
                    }
                } else {
                    can.actions.insert(action.name().to_owned(), allowed);
                }
            }
        }
        if let Some(form) = editable_form {
            can.editable_columns = cell_edit::editable_columns_for_row(columns, form, &fields, can.update, can.trashed);
        }
        rows.push((fields, key, can, action_urls));
    }

    let mut related: HashMap<(&'static str, &'static str), HashMap<String, Value>> = HashMap::new();
    let relations: Vec<&Relation> = columns.iter().flat_map(ColumnSpec::relations).collect();
    for relation in relations {
        if related.contains_key(&(relation.foreign_key, relation.title)) {
            continue;
        }
        let keys: BTreeSet<String> = rows
            .iter()
            .filter_map(|(fields, _, _, _)| fields.get(relation.foreign_key))
            .filter(|value| !value.is_null())
            .map(text)
            .collect();
        related.insert(
            (relation.foreign_key, relation.title),
            related_titles(panel, user, relation, keys.into_iter().collect()).await?,
        );
    }

    let row_versions = if R::CONFLICT_CHECK {
        let versioned: Vec<R::Model> = models
            .iter()
            .zip(&rows)
            .filter(|(_, (_, _, can, _))| {
                !can.trashed
                    && ((emit_version_on_update && can.update)
                        || !can.editable_columns.is_empty()
                        || can.actions.values().any(|&ok| ok))
            })
            .map(|(m, _)| m.clone())
            .collect();
        super::conflict::compute_row_versions::<R>(&panel.id, &versioned).await?
    } else {
        HashMap::new()
    };

    let mask_by_source: HashMap<&'static str, crate::vn_rules::MaskMode> = if apply_mask {
        columns
            .iter()
            .filter(|c| c.relation.is_none())
            .filter_map(|c| Some((c.source, c.mask?)))
            .collect()
    } else {
        HashMap::new()
    };
    let title_of = |relation: &Relation, fields: &Map<String, Value>| {
        fields
            .get(relation.foreign_key)
            .and_then(|fk| related.get(&(relation.foreign_key, relation.title))?.get(&text(fk)))
            .cloned()
            .unwrap_or(Value::Null)
    };
    let today = match columns.iter().any(|c| c.note.is_some() || c.tile.is_some()) {
        true => Some(laravel::now().in_tz(&panel.timezone)?.date()),
        false => None,
    };
    let mut warned_url_columns: HashSet<&str> = HashSet::new();
    Ok(models
        .iter()
        .zip(rows)
        .map(|(model, (fields, key, can, action_urls))| {
            let mut values = Map::new();
            let mut media = BTreeMap::new();
            let mut urls = BTreeMap::new();
            let mut notes = BTreeMap::new();
            let mut tile = None;
            let masked_row_raws: Vec<&str> = if apply_mask && !mask_by_source.is_empty() {
                mask_by_source
                    .keys()
                    .filter_map(|src| fields.get(*src).and_then(Value::as_str))
                    .filter(|s| !s.is_empty())
                    .collect()
            } else {
                Vec::new()
            };
            for column in columns {
                if let Some(today) = today {
                    let note = column.note.as_ref().and_then(|note| note.call(model, today));
                    if let Some(note) = note.filter(|note| !note.text.trim().is_empty()) {
                        notes.insert(column.schema.name.clone(), note);
                    }
                    tile = tile.or_else(|| column.tile.as_ref()?.call(model, today));
                }
                let mut value = match &column.relation {
                    Some(relation) => title_of(relation, &fields),
                    None => fields.get(column.source).cloned().unwrap_or(Value::Null),
                };
                let mut raw_masked_col: Option<String> = None;
                if apply_mask
                    && let Some(mode) = column.mask
                    && let Value::String(raw) = &value
                    && !raw.is_empty()
                {
                    raw_masked_col = Some(raw.clone());
                    value = Value::String(mode.apply(raw));
                }
                if matches!(column.schema.kind, ColumnKind::Image { .. }) {
                    value = uploads::first_path(&value);
                    if !value.is_null() {
                        let url = uploads::file_url(&panel.path, R::SLUG, &key, &column.schema.name, 0);
                        media.insert(column.schema.name.clone(), url);
                    }
                }
                if let Some(resolver) = &column.url
                    && let Some(candidate) = resolver.resolve(model)
                {
                    let leaks = apply_mask
                        && (raw_masked_col
                            .as_deref()
                            .is_some_and(|raw| crate::vn_rules::masked_url_leaks_raw(&candidate, raw))
                            || masked_row_raws
                                .iter()
                                .any(|raw| crate::vn_rules::masked_url_leaks_raw(&candidate, raw)));
                    if !leaks
                        && let Some(url) = checked_scoped_url(
                            Some(candidate),
                            resolver.scope,
                            "column",
                            &column.schema.name,
                            &mut warned_url_columns,
                        )
                    {
                        urls.insert(column.schema.name.clone(), url);
                    }
                }
                values.insert(column.schema.name.clone(), value);
                if let ColumnKind::Text {
                    description: Some(description),
                    ..
                } = &column.schema.kind
                {
                    let mut desc_val = match &column.description_relation {
                        Some(relation) => title_of(relation, &fields),
                        None => fields.get(description).cloned().unwrap_or(Value::Null),
                    };
                    if apply_mask
                        && let Some(mode) = mask_by_source.get(description.as_str())
                        && let Value::String(raw) = &desc_val
                        && !raw.is_empty()
                    {
                        desc_val = Value::String(mode.apply(raw));
                    }
                    values.insert(description.clone(), desc_val);
                }
            }
            let version = row_versions.get(&key).cloned();
            Row {
                key,
                can,
                media,
                urls,
                action_urls,
                notes,
                tile,
                title: None,
                version,
                values,
            }
        })
        .collect())
}

#[cfg(test)]
mod tests;
