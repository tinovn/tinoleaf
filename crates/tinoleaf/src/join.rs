//! A `#[belongs_to_many]` relation of a model, erased: reading and changing its join table for
//! `MultiSelect::belongs_to_many` and relation managers. Keys are text, as everywhere in schema v1.
//! Nothing here checks who may see what: callers intersect with the related resource's `query(user)`.

use std::any::{Any, TypeId};
use std::collections::HashMap;
use std::fmt;
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::db::{Builder, Condition, Expr, col, expr, sub, table};
use laravel::model::{AnyRelation, IntoKeys, JoinItem, ManyToMany, Model};

use crate::column::Relation;
use crate::http::support::parse_key;
use crate::panel::Panel;
use crate::resource::BoxFuture;
use crate::search::qualified;

/// The join table of one relation of `M`.
pub(crate) trait JoinTable<M>: Send + Sync {
    /// Keys of every record joined to `parent`, whatever the user may see.
    fn keys<'a>(&'a self, parent: &'a M) -> BoxFuture<'a, laravel::Result<Vec<String>>>;
    /// Keys of every record joined to each model in `parents` (`parent_key -> related_keys`), loaded in a
    /// single batch query when the underlying join table is directly addressable.
    fn keys_many<'a>(&'a self, parents: &'a [M]) -> BoxFuture<'a, laravel::Result<HashMap<String, Vec<String>>>>;
    /// Joins `keys` to `parent`. Keys that do not parse are skipped.
    fn attach<'a>(&'a self, parent: &'a M, keys: Vec<String>) -> BoxFuture<'a, laravel::Result<()>>;
    /// Removes the join rows of `keys` from `parent`. Keys that do not parse are skipped.
    fn detach<'a>(&'a self, parent: &'a M, keys: Vec<String>) -> BoxFuture<'a, laravel::Result<()>>;
}

/// The parent, related and join row types a relation method names.
type Types<M, R, J> = PhantomData<fn() -> (M, R, J)>;

struct Method<M, R, J, F> {
    method: F,
    types: Types<M, R, J>,
}

impl<M, R, J, F> Method<M, R, J, F>
where
    R: Model,
{
    fn parse(keys: &[String]) -> Vec<R::Key> {
        keys.iter().filter_map(|key| parse_key::<R::Key>(key)).collect()
    }
}

impl<M, R, J, F> JoinTable<M> for Method<M, R, J, F>
where
    M: Model,
    R: Model,
    J: JoinItem<R>,
    F: Fn(&M) -> ManyToMany<M, R, J> + Copy + Send + Sync + 'static,
    Vec<R::Key>: IntoKeys<R, J::Values>,
{
    fn keys<'a>(&'a self, parent: &'a M) -> BoxFuture<'a, laravel::Result<Vec<String>>> {
        Box::pin(async move {
            let related = (self.method)(parent).query().get().await?;
            Ok(related.iter().map(|model| R::META.key.get(model).to_string()).collect())
        })
    }

    fn keys_many<'a>(&'a self, parents: &'a [M]) -> BoxFuture<'a, laravel::Result<HashMap<String, Vec<String>>>> {
        Box::pin(async move {
            if parents.is_empty() {
                return Ok(HashMap::new());
            }
            let relation = M::__relation(TypeId::of::<F>())
                .and_then(|rel| rel.downcast_ref::<&'static dyn AnyRelation<M, R>>())
                .copied();
            if let Some(rel) = relation
                && let Some(jt) = rel.join_table()
            {
                let parent_keys: Vec<M::Key> = parents.iter().map(|p| M::META.key.get(p).clone()).collect();
                let mut query = table(jt.table)
                    .join(
                        R::META.table,
                        col(qualified(R::META.table, R::META.key.name()))
                            .eq(col(qualified(jt.table, jt.related_column))),
                    )
                    .select((
                        col(qualified(jt.table, jt.parent_column)),
                        col(qualified(R::META.table, R::META.key.name())),
                    ))
                    .filter(col(qualified(jt.table, jt.parent_column)).is_in(parent_keys));
                if let Some(conn) = R::META.connection.or(M::META.connection) {
                    query = query.connection(conn);
                }
                if let Some(morph) = &jt.morph {
                    query = query.filter(col(qualified(jt.table, morph.column)).eq(morph.name));
                }
                if let Some(cond) = rel.condition() {
                    query = query.filter(cond);
                }
                let pairs: Vec<(M::Key, R::Key)> = query.get().await?;
                let mut grouped: HashMap<String, Vec<String>> = HashMap::with_capacity(parents.len());
                for (p_key, r_key) in pairs {
                    grouped.entry(p_key.to_string()).or_default().push(r_key.to_string());
                }
                return Ok(grouped);
            }
            let mut fallback = HashMap::with_capacity(parents.len());
            for parent in parents {
                let p_key = M::META.key.get(parent).to_string();
                fallback.insert(p_key, self.keys(parent).await?);
            }
            Ok(fallback)
        })
    }

    fn attach<'a>(&'a self, parent: &'a M, keys: Vec<String>) -> BoxFuture<'a, laravel::Result<()>> {
        Box::pin(async move {
            let keys = Self::parse(&keys);
            if keys.is_empty() {
                return Ok(());
            }
            (self.method)(parent).attach(keys).await?;
            Ok(())
        })
    }

    fn detach<'a>(&'a self, parent: &'a M, keys: Vec<String>) -> BoxFuture<'a, laravel::Result<()>> {
        Box::pin(async move {
            let keys = Self::parse(&keys);
            if keys.is_empty() {
                return Ok(());
            }
            (self.method)(parent).detach(keys).await?;
            Ok(())
        })
    }
}

/// A join table carried by a field or a relation manager, which do not name `M` in their type. Equal when
/// it comes from the same relation method.
#[derive(Clone)]
pub(crate) struct Join {
    method: TypeId,
    table: Arc<dyn Any + Send + Sync>,
}

/// The join table behind the relation method `method`.
pub(crate) fn join_table<M, R, J, F>(method: F) -> Arc<dyn JoinTable<M>>
where
    M: Model,
    R: Model,
    J: JoinItem<R>,
    F: Fn(&M) -> ManyToMany<M, R, J> + Copy + Send + Sync + 'static,
    Vec<R::Key>: IntoKeys<R, J::Values>,
{
    Arc::new(Method::<M, R, J, F> {
        method,
        types: PhantomData,
    })
}

impl Join {
    pub(crate) fn new<M, R, J, F>(method: F) -> Self
    where
        M: Model,
        R: Model,
        J: JoinItem<R>,
        F: Fn(&M) -> ManyToMany<M, R, J> + Copy + Send + Sync + 'static,
        Vec<R::Key>: IntoKeys<R, J::Values>,
    {
        let table = join_table(method);
        Self {
            method: TypeId::of::<F>(),
            table: Arc::new(table),
        }
    }

    /// The join table, when `M` is the model it was made for.
    pub(crate) fn table<M: 'static>(&self) -> Option<Arc<dyn JoinTable<M>>> {
        self.table.downcast_ref::<Arc<dyn JoinTable<M>>>().cloned()
    }

    /// Unique `TypeId` of the relation method, for deduplicating batch join reads across fields and relations.
    pub(crate) fn method_id(&self) -> TypeId {
        self.method
    }
}

impl PartialEq for Join {
    fn eq(&self, other: &Self) -> bool {
        self.method == other.method
    }
}

impl fmt::Debug for Join {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("Join")
            .field("method", &self.method)
            .finish_non_exhaustive()
    }
}

impl Relation {
    /// Whether `user` has `can_view_any` on the registered target resource of this `belongs_to` relation.
    pub(crate) fn target_can_view_any<U: Send + Sync + 'static>(&self, panel: &Panel<U>, user: &U) -> bool {
        panel
            .resources()
            .find(|resource| resource.model().0 == self.model)
            .is_some_and(|related| related.can_view_any(user))
    }

    /// `main_table.foreign_key IN (SELECT _tl_rel.pk FROM (<TargetResource::query(user) live + folded search>) AS _tl_rel)`.
    /// Returns `Ok(None)` when `needle` trims to empty or `!TargetResource::can_view_any(user)`.
    pub(crate) fn search_condition<U: Send + Sync + 'static>(
        &self,
        panel: &Panel<U>,
        user: &U,
        main_table: &str,
        needle: &str,
    ) -> laravel::Result<Option<Condition>> {
        let Some(related) = panel.resources().find(|resource| resource.model().0 == self.model) else {
            return Ok(None);
        };
        if !related.can_view_any(user) {
            return Ok(None);
        }
        let Some(ids_sub) = related.scoped_search_ids(user, self.title, needle)? else {
            return Ok(None);
        };
        Ok(Some(col(qualified(main_table, self.foreign_key)).is_in(ids_sub)))
    }

    /// `builder` joined once to the titles inside `TargetResource::query(user)`, and the title to order by. Falls back
    /// to [`Self::order_expr`] when the join could repeat a row. `None` when `!TargetResource::can_view_any(user)`.
    pub(crate) fn join_title<M: Model, U: Send + Sync + 'static>(
        &self,
        panel: &Panel<U>,
        user: &U,
        builder: Builder<M>,
    ) -> laravel::Result<(Builder<M>, Option<Expr>)> {
        let main_table = M::META.table;
        let Some(related) = panel.resources().find(|resource| resource.model().0 == self.model) else {
            return Ok((builder, None));
        };
        if !related.can_view_any(user) {
            return Ok((builder, None));
        }
        let Some(titles) = related.scoped_titles(user, self.title)? else {
            return Ok((builder, self.order_expr(panel, user, main_table)));
        };
        let on = col("_tl_sort._tl_key").eq(col(qualified(main_table, self.foreign_key)));
        Ok((
            builder.left_join(sub(titles, "_tl_sort"), on),
            Some(col("_tl_sort._tl_title")),
        ))
    }

    /// Correlated scalar subquery expression reading `_tl_rel.<title>` for `main_table.<foreign_key>`
    /// strictly within `TargetResource::query(user)` (and excluding soft-deleted target rows).
    /// Returns `None` when `!TargetResource::can_view_any(user)`.
    fn order_expr<U: Send + Sync + 'static>(&self, panel: &Panel<U>, user: &U, main_table: &str) -> Option<Expr> {
        let related = panel.resources().find(|resource| resource.model().0 == self.model)?;
        if !related.can_view_any(user) {
            return None;
        }
        let outer_fk = col(qualified(main_table, self.foreign_key));
        Some(expr(related.scoped_title_subquery(user, self.title, outer_fk)))
    }
}
