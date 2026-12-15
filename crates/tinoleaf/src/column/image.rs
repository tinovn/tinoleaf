use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::{ColumnKind, ImageRounded};
use crate::value::FileValue;

/// A thumbnail of the image that a [`FileUpload`](crate::FileUpload) field of the same name keeps:
/// `ImageColumn::make(Product::image_path)`. The browser loads it from the panel's own `_files` route,
/// with the same checks as opening the record.
#[derive(Clone, Debug)]
pub struct ImageColumn<M> {
    base: ColumnBase,
    rounded: Option<ImageRounded>,
    model: PhantomData<fn() -> M>,
}

column_options!(ImageColumn);

impl<M: Model> ImageColumn<M> {
    /// Takes the column of a `FileUpload` field: `String`, `Option<String>` or a list of strings.
    pub fn make<T: FileValue>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(column.name()),
            rounded: None,
            model: PhantomData,
        }
    }

    /// A round thumbnail, for people.
    #[must_use]
    pub fn circular(mut self) -> Self {
        self.rounded = Some(ImageRounded::Full);
        self
    }
}

impl<M> From<ImageColumn<M>> for TableColumn<M> {
    fn from(column: ImageColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        let kind = ColumnKind::Image {
            rounded: column.rounded,
        };
        TableColumn::new(column.base.spec(name, kind, None))
    }
}
