//! What a column computes from a record besides its value: the colored note under a cell and the icon tile
//! before the first one.

use std::any::Any;
use std::fmt;
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::time::civil::Date;

type RecordFn<M, T> = dyn Fn(&M, Date) -> Option<T> + Send + Sync;

/// A `|record, today| Option<T>` closure without its model type, as `ColumnSpec` keeps it.
pub(crate) struct ErasedRecordFn<T> {
    inner: Arc<dyn Any + Send + Sync>,
    out: PhantomData<fn() -> T>,
}

impl<T> Clone for ErasedRecordFn<T> {
    fn clone(&self) -> Self {
        Self {
            inner: Arc::clone(&self.inner),
            out: PhantomData,
        }
    }
}

impl<T> fmt::Debug for ErasedRecordFn<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("ErasedRecordFn")
    }
}

impl<T: 'static> ErasedRecordFn<T> {
    pub(crate) fn new<M: 'static>(compute: impl Fn(&M, Date) -> Option<T> + Send + Sync + 'static) -> Self {
        let compute: Box<RecordFn<M, T>> = Box::new(compute);
        Self {
            inner: Arc::new(compute),
            out: PhantomData,
        }
    }

    /// `None` too when the closure is of another model.
    pub(crate) fn call<M: 'static>(&self, record: &M, today: Date) -> Option<T> {
        self.inner.downcast_ref::<Box<RecordFn<M, T>>>()?(record, today)
    }
}
