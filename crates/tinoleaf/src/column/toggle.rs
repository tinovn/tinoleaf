use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::ColumnKind;
use crate::value::BoolValue;

/// A column showing a boolean as an on/off switch, not editable in the row:
/// `ToggleColumn::make(Product::visible)`.
#[derive(Clone, Debug)]
pub struct ToggleColumn<M> {
    base: ColumnBase,
    model: PhantomData<fn() -> M>,
}

column_options!(ToggleColumn);

impl<M: Model> ToggleColumn<M> {
    /// Takes a `bool` column.
    pub fn make<T: BoolValue>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(column.name()),
            model: PhantomData,
        }
    }
}

impl<M> From<ToggleColumn<M>> for TableColumn<M> {
    fn from(column: ToggleColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        TableColumn::new(column.base.spec(name, ColumnKind::Toggle, None))
    }
}
