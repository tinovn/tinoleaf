//! `_relations`: the records related to one record through a relation manager declared on its resource
//! (`schema/v1/http-contract.md` §4). Parent first, then child: the parent resource (`404`), its
//! `view_any` (`403`), the parent through its `query(user)` (`404`) and `view` (`403`), the relation and
//! the kind the operation needs (`404`), `view_any` of the child (`403`), and `update(parent)` before
//! any write or attach list (`403` before `422`). Every child query starts from `Child::query(user)`
//! narrowed to the parent, so a child of another parent, or one out of the user's sight, is `404`.

use std::collections::{BTreeMap, BTreeSet};

use laravel::auth::{Auth, Authenticatable};
use laravel::db::{Builder, Condition, col};
use laravel::http::{Created, Json, Request, Response, StatusCode};
use laravel::model::Model;
use laravel::rate_limit::{self, Limit};
use laravel::routing::Params;
use laravel::time::ToSpan;
use laravel::validation::invalid;
use serde_json::Value;
use std::sync::Arc;

use super::actions::{BulkInput, MAX_IDS};
use super::auth::auth_id_text;
use super::records::{
    apply_reorder, check_field_relations, find, in_scope, parse_reorder_keys, prepare_write, validate_with_deferred,
};
use super::rows::{self, RowsQuery};
use super::support::{current_user, fields_and_key, forbidden, locked, not_found, parse_key, transaction, writing};
use super::{conflict, reorder_access, trash};
use crate::form::FormSpec;
use crate::i18n::{self, Text};
use crate::join::JoinTable;
use crate::panel::Panel;
use crate::relation_manager::ForeignKey;
use crate::resource::Resource;
use crate::schema::{
    ActionResult, Choice, Notification, NotificationStatus, Options, RelationKind, Saved, TabCountsResponse,
};
use crate::search::{self, MAX_QUERY_CHARS, qualified};
use crate::table::TableSpec;

/// Choices `_attach-options` returns, as `_options`.
const MAX_CHOICES: u64 = 50;

/// What a request asks of a relation.
pub(crate) enum RelationOp<'a> {
    Rows(Box<RowsQuery>),
    Count,
    Create(&'a mut Request),
    Update(&'a str, &'a mut Request),
    Delete(&'a str),
    Reorder(&'a Request),
    AttachOptions(String),
    Attach(&'a Request),
    Detach(&'a Request),
}

impl RelationOp<'_> {
    /// The kind of relation the operation needs; rows are read from either.
    fn kind(&self) -> Option<RelationKind> {
        match self {
            Self::Rows(_) | Self::Count => None,
            Self::Create(_) | Self::Update(..) | Self::Delete(_) | Self::Reorder(_) => Some(RelationKind::HasMany),
            Self::AttachOptions(_) | Self::Attach(_) | Self::Detach(_) => Some(RelationKind::BelongsToMany),
        }
    }
}

/// The answer to a [`RelationOp`].
pub(crate) enum RelationReply {
    Rows(Value),
    Count(u64),
    Saved(Saved),
    Deleted,
    Reordered,
    Options(Options),
    Done(ActionResult),
}

/// The record `key` whose relations are asked for, once the user may view it.
async fn parent<R: Resource>(user: &R::User, key: &str) -> laravel::Result<R::Model> {
    if !R::can_view_any(user) {
        return Err(forbidden());
    }
    let parent = find::<R>(user, key).await?;
    if !R::can_view(user, &parent) {
        return Err(forbidden());
    }
    Ok(parent)
}

/// The number of rows of each relation of a record in `names` (all of them when empty), by name. A relation this user
/// may not list, or that does not exist, is left out.
pub(crate) async fn counts<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    key: &str,
    names: &[&str],
) -> laravel::Result<TabCountsResponse> {
    let parent = parent::<R>(&user, key).await?;
    let (_, parent_key) = fields_and_key(&parent, <R::Model as Model>::META.key.name())?;
    let mut counts = BTreeMap::new();
    for relation in R::relations() {
        let Some(relation) = relation.records() else {
            continue;
        };
        let name = relation.name();
        if !(names.is_empty() || names.contains(&name)) || !relation.child_can_view_any(&user) {
            continue;
        }
        let reply = relation.run(panel, Arc::clone(&user), &parent, &parent_key, RelationOp::Count);
        if let RelationReply::Count(count) = reply.await? {
            counts.insert(name.to_owned(), count);
        }
    }
    Ok(TabCountsResponse { counts })
}

/// Checks the parent and the relation, then runs `op` on its children.
pub(crate) async fn run<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    key: &str,
    name: &str,
    op: RelationOp<'_>,
) -> laravel::Result<RelationReply> {
    let parent = parent::<R>(&user, key).await?;
    let relation = R::relations()
        .into_iter()
        .find(|relation| relation.name() == name)
        .ok_or_else(not_found)?;
    let relation = relation.records().ok_or_else(not_found)?;
    if op.kind().is_some_and(|kind| kind != relation.kind()) {
        return Err(not_found());
    }
    if !relation.child_can_view_any(&user) {
        return Err(forbidden());
    }
    if !matches!(op, RelationOp::Rows(_) | RelationOp::Count) {
        if !R::can_update(&user, &parent) {
            return Err(forbidden());
        }
        if trash::is_trashed::<R>(&parent) {
            return Err(laravel::abort_with(409, Text::ParentTrashed.get(panel.locale)));
        }
    }
    let (_, parent_key) = fields_and_key(&parent, <R::Model as Model>::META.key.name())?;
    relation.run(panel, user, &parent, &parent_key, op).await
}

/// A `has_many` relation: children whose foreign key holds the parent's key. The server sets that key on
/// every child it writes, whatever the body sends.
pub(crate) async fn has_many<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    foreign: &dyn ForeignKey<R::Model>,
    table: TableSpec,
    form: Option<&FormSpec>,
    parent_key: &str,
    op: RelationOp<'_>,
) -> laravel::Result<RelationReply> {
    let of_parent = foreign.condition(parent_key).ok_or_else(not_found)?;
    // The parent's key goes into the input before validation, over anything the body sends: a required
    // foreign key passes, and a child cannot be moved to another parent.
    let pin_input = |request: &mut Request| -> laravel::Result<()> {
        let (name, value) = (foreign.name(), foreign.input(parent_key).ok_or_else(not_found)?);
        request.transform_input(move |input| {
            input.insert(name.to_owned(), value.clone());
        });
        Ok(())
    };
    match op {
        RelationOp::Rows(query) => {
            let builder = R::query(&user).filter(of_parent);
            Ok(RelationReply::Rows(
                rows::rows_of_relation::<R>(panel, &user, *query, table, form.is_some(), builder).await?,
            ))
        }
        RelationOp::Count => {
            let builder = R::query(&user).filter(of_parent);
            Ok(RelationReply::Count(
                rows::count_of::<R>(panel, &user, &table, builder).await?,
            ))
        }
        RelationOp::Create(request) => {
            let form = form.ok_or_else(not_found)?;
            if !R::can_create(&user) {
                return Err(forbidden());
            }
            let prepared = prepare_write(panel.locale, &form.fields, request, None)?;
            pin_input(request)?;
            let input: R::CreateInput = validate_with_deferred(request, prepared.deferred_errors).await?;
            check_field_relations(panel, &user, &form.fields, &prepared.body).await?;
            let key = writing::<R, _>(async move || {
                let mut child = R::create(input).await?;
                foreign.pin(&mut child, parent_key).await?;
                in_scope::<R>(&user, &child).await
            })
            .await?;
            Ok(RelationReply::Saved(Saved { key }))
        }
        RelationOp::Update(child_key, request) => {
            let form = form.ok_or_else(not_found)?;
            if R::CONFLICT_CHECK {
                let parsed_key = parse_key::<<R::Model as Model>::Key>(child_key).ok_or_else(not_found)?;
                let key = writing::<R, _>(async || {
                    let child = locked::<R>(R::query(&user).filter(of_parent))
                        .find(parsed_key)
                        .await?
                        .ok_or_else(not_found)?;
                    if !R::can_update(&user, &child) || trash::is_trashed::<R>(&child) {
                        return Err(forbidden());
                    }
                    let mut raw_body: serde_json::Map<String, Value> = request.json()?;
                    let expected_version =
                        conflict::extract_expected_version(panel.locale, &mut raw_body, "_expected_version")?;
                    request.transform_input(|input| {
                        input.remove("_expected_version");
                    });
                    if let Some(expected) = expected_version {
                        let current_version = conflict::compute_record_version::<R>(&panel.id, &child).await?;
                        if !conflict::versions_match(&expected, &current_version) {
                            let err = conflict::build_form_conflict_error::<R>(
                                panel,
                                &user,
                                &child,
                                form,
                                current_version,
                                &expected,
                                &raw_body,
                            )
                            .await?;
                            return Err(conflict::abort_conflict(err));
                        }
                    }
                    let (held, _) = fields_and_key(&child, <R::Model as Model>::META.key.name())?;
                    let prepared = prepare_write(panel.locale, &form.fields, request, Some(&held))?;
                    pin_input(request)?;
                    let input: R::UpdateInput = validate_with_deferred(request, prepared.deferred_errors).await?;
                    check_field_relations(panel, &user, &form.fields, &prepared.body).await?;
                    let mut child = R::update(child, input).await?;
                    foreign.pin(&mut child, parent_key).await?;
                    in_scope::<R>(&user, &child).await
                })
                .await?;
                return Ok(RelationReply::Saved(Saved { key }));
            }
            let child = child_of::<R>(R::query(&user).filter(of_parent), child_key).await?;
            if !R::can_update(&user, &child) || trash::is_trashed::<R>(&child) {
                return Err(forbidden());
            }
            let (held, _) = fields_and_key(&child, <R::Model as Model>::META.key.name())?;
            let prepared = prepare_write(panel.locale, &form.fields, request, Some(&held))?;
            pin_input(request)?;
            let input: R::UpdateInput = validate_with_deferred(request, prepared.deferred_errors).await?;
            check_field_relations(panel, &user, &form.fields, &prepared.body).await?;
            let key = writing::<R, _>(async move || {
                let mut child = R::update(child, input).await?;
                foreign.pin(&mut child, parent_key).await?;
                in_scope::<R>(&user, &child).await
            })
            .await?;
            Ok(RelationReply::Saved(Saved { key }))
        }
        RelationOp::Delete(child_key) => {
            let child = child_of::<R>(trash::live::<R>(&user).filter(of_parent), child_key).await?;
            if !R::can_delete(&user, &child) {
                return Err(forbidden());
            }
            let gone = trash::delete::<R>(child).await?;
            trash::forget::<R>(&Vec::from_iter(gone)).await;
            Ok(RelationReply::Deleted)
        }
        RelationOp::Reorder(request) => {
            let reorder = table.reorder.as_ref().ok_or_else(not_found)?;
            let keys = parse_reorder_keys(panel.locale, request)?;
            let records = reorder_access::ordered_records::<R>(
                panel.locale,
                &user,
                trash::live::<R>(&user).filter(of_parent),
                &keys,
            )
            .await?;
            apply_reorder::<R>(panel, &user, reorder, table.before_reorder.as_ref(), records).await?;
            Ok(RelationReply::Reordered)
        }
        RelationOp::AttachOptions(_) | RelationOp::Attach(_) | RelationOp::Detach(_) => Err(not_found()),
    }
}

/// Records whose `foreign` column holds `group`, without the record `open`: rows only, and none without a group.
pub(crate) async fn siblings<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    group: Option<&str>,
    foreign: &dyn ForeignKey<R::Model>,
    table: TableSpec,
    open: Option<&str>,
    op: RelationOp<'_>,
) -> laravel::Result<RelationReply> {
    let query = match op {
        RelationOp::Rows(query) => Some(query),
        RelationOp::Count => None,
        _ => return Err(not_found()),
    };
    let of_group = match group {
        Some(group) => foreign.condition(group).ok_or_else(not_found)?,
        None => among::<R>(&[])?,
    };
    let mut builder = R::query(&user).filter(of_group);
    if let Some(key) = open.and_then(parse_key::<<R::Model as Model>::Key>) {
        let meta = <R::Model as Model>::META;
        builder = builder.filter(col(qualified(meta.table, meta.key.name())).ne(key));
    }
    Ok(match query {
        Some(query) => RelationReply::Rows(rows::rows_of::<R>(panel, &user, *query, table, builder).await?),
        None => RelationReply::Count(rows::count_of::<R>(panel, &user, &table, builder).await?),
    })
}

/// The child `raw` among `children`; `404` when it is not one of them.
async fn child_of<R: Resource>(children: Builder<R::Model>, raw: &str) -> laravel::Result<R::Model> {
    let key = parse_key::<<R::Model as Model>::Key>(raw).ok_or_else(not_found)?;
    children.find(key).await?.ok_or_else(not_found)
}

/// A `belongs_to_many` relation: records joined to the parent through the join table. Attaching and
/// detaching change only the join table, never the records.
pub(crate) async fn belongs_to_many<M: Send + Sync, R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    join: &dyn JoinTable<M>,
    title: &'static str,
    table: TableSpec,
    parent: &M,
    op: RelationOp<'_>,
) -> laravel::Result<RelationReply> {
    let joined = join.keys(parent).await?;
    let locale = panel.locale;
    let singular = R::label();
    match op {
        RelationOp::Rows(query) => {
            let builder = R::query(&user).filter(among::<R>(&joined)?);
            Ok(RelationReply::Rows(
                rows::rows_of::<R>(panel, &user, *query, table, builder).await?,
            ))
        }
        RelationOp::Count => {
            let builder = R::query(&user).filter(among::<R>(&joined)?);
            Ok(RelationReply::Count(
                rows::count_of::<R>(panel, &user, &table, builder).await?,
            ))
        }
        RelationOp::AttachOptions(q) => {
            let q = q.trim();
            if q.chars().count() > MAX_QUERY_CHARS {
                invalid!(q => Text::SearchTooLong.get(locale));
            }
            let mut builder = trash::live::<R>(&user);
            if let Some(condition) = search::condition::<R::Model>(&[title], q)? {
                builder = builder.filter(condition);
            }
            let model_table = <R::Model as Model>::META.table;
            let key_column = <R::Model as Model>::META.key.name();
            // Joined records are left out: a few more are read so that a page of 50 stays full.
            let models = builder
                .order_by(col(qualified(model_table, title)).asc())
                .limit(MAX_CHOICES + joined.len() as u64)
                .get()
                .await?;
            let mut data = Vec::new();
            for model in &models {
                let (fields, key) = fields_and_key(model, key_column)?;
                if joined.contains(&key) {
                    continue;
                }
                let label = match fields.get(title) {
                    Some(Value::String(text)) => text.clone(),
                    Some(Value::Null) | None => String::new(),
                    Some(other) => other.to_string(),
                };
                data.push(Choice { value: key, label });
                if data.len() as u64 == MAX_CHOICES {
                    break;
                }
            }
            Ok(RelationReply::Options(Options { data }))
        }
        RelationOp::Attach(request) => {
            let body: serde_json::Map<String, Value> = request.json()?;
            let Some(Value::String(id)) = body.get("id") else {
                invalid!(id => Text::ChoiceNotAllowed.get(locale));
            };
            // Only a record the user may list, outside the trash; another is as if it did not exist.
            let key = parse_key::<<R::Model as Model>::Key>(id).ok_or_else(not_found)?;
            trash::live::<R>(&user).find(key).await?.ok_or_else(not_found)?;
            if !joined.contains(id) {
                let keys = vec![id.clone()];
                transaction::<R::Model, _>(async move || join.attach(parent, keys).await).await?;
            }
            Ok(RelationReply::Done(done(i18n::attached_title(locale, singular))))
        }
        RelationOp::Detach(request) => {
            let body: BulkInput = request.validate().await?;
            let ids: BTreeSet<String> = body.ids.unwrap_or_default().into_iter().collect();
            if ids.is_empty() || ids.len() > MAX_IDS {
                invalid!(ids => Text::IdsCount.get(locale));
            }
            // Each must be joined and in the user's sight: one that is not is `404` for the whole batch.
            let visible = R::query(&user)
                .filter(among::<R>(&joined)?)
                .find_many(
                    ids.iter()
                        .map(|id| parse_key::<<R::Model as Model>::Key>(id))
                        .collect::<Option<Vec<_>>>()
                        .ok_or_else(not_found)?,
                )
                .await?;
            if visible.len() != ids.len() {
                return Err(not_found());
            }
            let count = ids.len();
            let keys: Vec<String> = ids.into_iter().collect();
            transaction::<R::Model, _>(async move || join.detach(parent, keys).await).await?;
            Ok(RelationReply::Done(done(i18n::detached_title(locale, count, singular))))
        }
        RelationOp::Create(_) | RelationOp::Update(..) | RelationOp::Delete(_) | RelationOp::Reorder(_) => {
            Err(not_found())
        }
    }
}

/// Records of `R` whose key is one of `keys` (none for an empty list).
fn among<R: Resource>(keys: &[String]) -> laravel::Result<Condition> {
    let model_table = <R::Model as Model>::META.table;
    let column = col(qualified(model_table, <R::Model as Model>::META.key.name()));
    let parsed: Vec<<R::Model as Model>::Key> = keys.iter().filter_map(|key| parse_key(key)).collect();
    Ok(if parsed.is_empty() {
        column.is_null()
    } else {
        column.is_in(parsed)
    })
}

fn done(title: String) -> ActionResult {
    ActionResult {
        notification: Notification {
            status: NotificationStatus::Success,
            title,
            body: None,
        },
        redirect: None,
        fill_form: serde_json::Map::new(),
    }
}

/// One `_relations` request: the parent resource, then [`run`].
async fn answer<U: Authenticatable>(
    auth: Auth<U>,
    panel: &Panel<U>,
    (slug, key, name): (String, String, String),
    op: RelationOp<'_>,
) -> laravel::Result<RelationReply> {
    let user = Arc::new(current_user(&auth).await?);
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    resource.run_relation(panel, user, &key, &name, op).await
}

fn unexpected() -> laravel::Error {
    laravel::abort_with(500, "unexpected relation reply")
}

pub(crate) async fn rows<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(path): Params<(String, String, String)>,
    request: Request,
) -> laravel::Result<Json<Value>> {
    let query: RowsQuery = request.query().await?;
    match answer(auth, &panel, path, RelationOp::Rows(Box::new(query))).await? {
        RelationReply::Rows(rows) => Ok(Json(rows)),
        _ => Err(unexpected()),
    }
}

#[laravel::query]
struct CountsQuery {
    /// Names of relations, joined by `,`.
    #[default]
    relations: String,
}

/// `_relation-counts/{resource}/{key}`: one request for the numbers on every tab of a record's page.
pub(crate) async fn show_counts<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, key)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Json<TabCountsResponse>> {
    let user = Arc::new(current_user(&auth).await?);
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let query: CountsQuery = request.query().await?;
    let names: Vec<&str> = query.relations.split(',').filter(|name| !name.is_empty()).collect();
    rate_limit::attempt(
        &format!("tinoleaf:{}:relation-counts:{}", panel.id, auth_id_text(&*user)?),
        Limit::per(60, 1.minutes()),
    )
    .await??;
    Ok(Json(resource.relation_counts(&panel, user, &key, &names).await?))
}

pub(crate) async fn create<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(path): Params<(String, String, String)>,
    mut request: Request,
) -> laravel::Result<Created<Saved>> {
    match answer(auth, &panel, path, RelationOp::Create(&mut request)).await? {
        RelationReply::Saved(saved) => Ok(Created(saved)),
        _ => Err(unexpected()),
    }
}

pub(crate) async fn update<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, key, name, child)): Params<(String, String, String, String)>,
    mut request: Request,
) -> laravel::Result<Response> {
    let reply = answer(
        auth,
        &panel,
        (slug, key, name),
        RelationOp::Update(&child, &mut request),
    )
    .await;
    match reply {
        Ok(RelationReply::Saved(saved)) => conflict::into_json_response(Ok(saved)),
        Ok(_) => Err(unexpected()),
        Err(err) => conflict::into_json_response::<Saved>(Err(err)),
    }
}

pub(crate) async fn delete<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, key, name, child)): Params<(String, String, String, String)>,
) -> laravel::Result<StatusCode> {
    match answer(auth, &panel, (slug, key, name), RelationOp::Delete(&child)).await? {
        RelationReply::Deleted => Ok(StatusCode::NO_CONTENT),
        _ => Err(unexpected()),
    }
}

pub(crate) async fn reorder<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(path): Params<(String, String, String)>,
    request: Request,
) -> laravel::Result<StatusCode> {
    match answer(auth, &panel, path, RelationOp::Reorder(&request)).await? {
        RelationReply::Reordered => Ok(StatusCode::NO_CONTENT),
        _ => Err(unexpected()),
    }
}

#[laravel::query]
pub(crate) struct AttachOptionsQuery {
    #[default]
    pub q: String,
}

pub(crate) async fn attach_options<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(path): Params<(String, String, String)>,
    request: Request,
) -> laravel::Result<Json<Options>> {
    let query: AttachOptionsQuery = request.query().await?;
    match answer(auth, &panel, path, RelationOp::AttachOptions(query.q)).await? {
        RelationReply::Options(options) => Ok(Json(options)),
        _ => Err(unexpected()),
    }
}

pub(crate) async fn attach<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(path): Params<(String, String, String)>,
    request: Request,
) -> laravel::Result<Json<ActionResult>> {
    match answer(auth, &panel, path, RelationOp::Attach(&request)).await? {
        RelationReply::Done(result) => Ok(Json(result)),
        _ => Err(unexpected()),
    }
}

pub(crate) async fn detach<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(path): Params<(String, String, String)>,
    request: Request,
) -> laravel::Result<Json<ActionResult>> {
    match answer(auth, &panel, path, RelationOp::Detach(&request)).await? {
        RelationReply::Done(result) => Ok(Json(result)),
        _ => Err(unexpected()),
    }
}
