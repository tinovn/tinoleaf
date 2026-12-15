use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{EntryBase, InfolistEntry, entry_options};
use crate::schema::EntryKind;
use crate::value::FileValue;

/// The image or images that a [`FileUpload`](crate::FileUpload) field of the same name keeps, on the
/// view page: `ImageEntry::make(Product::image_path)`.
#[derive(Clone, Debug)]
pub struct ImageEntry<M> {
    base: EntryBase,
    model: PhantomData<fn() -> M>,
}

entry_options!(ImageEntry);

impl<M: Model> ImageEntry<M> {
    /// Takes the column of a `FileUpload` field: `String`, `Option<String>` or a list of strings.
    pub fn make<T: FileValue>(column: Column<M, T>) -> Self {
        Self {
            base: EntryBase::new(column.name()),
            model: PhantomData,
        }
    }
}

impl<M> From<ImageEntry<M>> for InfolistEntry<M> {
    fn from(entry: ImageEntry<M>) -> Self {
        let name = entry.base.column.to_owned();
        InfolistEntry::new(entry.base.spec(name, EntryKind::Image { multiple: false }, None))
    }
}
