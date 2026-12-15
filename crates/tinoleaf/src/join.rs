//! A `#[belongs_to_many]` relation of a model, erased: reading and changing its join table for
//! `MultiSelect::belongs_to_many` and relation managers. Keys are text, as everywhere in schema v1.
//! Nothing here checks who may see what: callers intersect with the related resource's `query(user)`.

use std::any::{Any, TypeId};
use std::fmt;
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::model::{IntoKeys, JoinItem, ManyToMany, Model};

use crate::http::support::parse_key;
use crate::resource::BoxFuture;

/// The join table of one relation of `M`.
pub(crate) trait JoinTable<M>: Send + Sync {
    /// Keys of every record joined to `parent`, whatever the user may see.
    fn keys<'a>(&'a self, parent: &'a M) -> BoxFuture<'a, laravel::Result<Vec<String>>>;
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
