//! Server-computed dynamic choices (`options_using`) and their request context (`OptionsContext`).

use std::any::{Any, TypeId};
use std::fmt;
use std::future::Future;
use std::marker::PhantomData;
use std::sync::Arc;

use serde_json::{Map, Value};

use crate::resource::BoxFuture;
use crate::schema::{Choice, Locale};

/// Context passed to a field's `.options_using(..)` callback, both when the browser asks
/// `POST {path}/_options/{resource}/{field_path}` and when the server re-validates submitted values on save.
#[derive(Clone, Debug)]
pub struct OptionsContext<U> {
    /// The signed-in user.
    pub user: Arc<U>,
    /// The panel's locale (`Locale::Vi` or `Locale::En`).
    pub locale: Locale,
    /// Key of the record being edited or acted on; `Some` only after `can_update` (edit form) or
    /// `can_run` (single-record custom action) passed. Always `None` on create forms and bulk/header actions.
    pub record: Option<String>,
    /// Current values of the whole form or action dialog. Supplied by the client when fetching options
    /// (use for filtering only); normalized by the server when re-validating on save.
    pub form: Map<String, Value>,
    /// Enclosing `Repeater` item when the field lives inside a repeater; `None` otherwise.
    pub item: Option<Map<String, Value>>,
    /// Zero-based path of the enclosing repeater item (for example `[2]` or `[2, 0]`); empty outside a repeater.
    pub item_index: Vec<usize>,
    /// Search text typed by the user (empty when re-validating on save).
    pub q: String,
}

/// Async provider computing the allowed choices of a `Select` or `MultiSelect` field for user type `U`.
pub(crate) trait OptionsProvider<U>: Send + Sync {
    fn load(&self, ctx: OptionsContext<U>) -> BoxFuture<'static, laravel::Result<Vec<Choice>>>;
}

struct TypedOptionsProvider<U, F>(F, PhantomData<fn(OptionsContext<U>)>);

impl<U, F, Fut> OptionsProvider<U> for TypedOptionsProvider<U, F>
where
    U: Send + Sync + 'static,
    F: Fn(OptionsContext<U>) -> Fut + Send + Sync + 'static,
    Fut: Future<Output = laravel::Result<Vec<Choice>>> + Send + 'static,
{
    fn load(&self, ctx: OptionsContext<U>) -> BoxFuture<'static, laravel::Result<Vec<Choice>>> {
        Box::pin((self.0)(ctx))
    }
}

/// Type-erased `.options_using(..)` provider kept inside [`super::FieldSpec`] so `Select<M>` and
/// `MultiSelect<M>` stay generic only over `M`.
#[derive(Clone)]
pub(crate) struct ErasedOptionsProvider {
    pub(crate) user_type: (TypeId, &'static str),
    inner: Arc<dyn Any + Send + Sync>,
}

impl fmt::Debug for ErasedOptionsProvider {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ErasedOptionsProvider")
            .field("user_type", &self.user_type.1)
            .finish()
    }
}

impl ErasedOptionsProvider {
    pub(crate) fn new<U, F, Fut>(loader: F) -> Self
    where
        U: Send + Sync + 'static,
        F: Fn(OptionsContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<Vec<Choice>>> + Send + 'static,
    {
        let erased: Arc<dyn OptionsProvider<U>> = Arc::new(TypedOptionsProvider(loader, PhantomData));
        Self {
            user_type: (TypeId::of::<U>(), std::any::type_name::<U>()),
            inner: Arc::new(erased),
        }
    }

    pub(crate) fn as_provider<U: 'static>(&self) -> Option<&Arc<dyn OptionsProvider<U>>> {
        self.inner.downcast_ref::<Arc<dyn OptionsProvider<U>>>()
    }
}
