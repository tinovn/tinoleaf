use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::{ColumnKind, DateFormat};
use crate::value::TemporalValue;

/// A column shown as a date (`civil::Date`) or a date and time in the panel time zone (`Timestamp`):
/// `DateColumn::make(Product::created_at)`.
#[derive(Clone, Debug)]
pub struct DateColumn<M> {
    base: ColumnBase,
    format: DateFormat,
    model: PhantomData<fn() -> M>,
}

column_options!(DateColumn);

impl<M: Model> DateColumn<M> {
    /// Takes a date or timestamp column; its type decides whether the time is shown.
    pub fn make<T: TemporalValue>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(column.name()),
            format: T::FORMAT,
            model: PhantomData,
        }
    }
}

impl<M> From<DateColumn<M>> for TableColumn<M> {
    fn from(column: DateColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        let kind = ColumnKind::Date {
            format: column.format,
            lunar: false,
        };
        TableColumn::new(column.base.spec(name, kind, None))
    }
}
