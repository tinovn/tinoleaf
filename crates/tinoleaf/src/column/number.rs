use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::ColumnKind;
use crate::value::NumberValue;

/// A column shown as a number: `NumberColumn::make(Product::stock).suffix("cái")`.
#[derive(Clone, Debug)]
pub struct NumberColumn<M> {
    base: ColumnBase,
    decimals: Option<u8>,
    suffix: Option<String>,
    model: PhantomData<fn() -> M>,
}

column_options!(NumberColumn);

impl<M: Model> NumberColumn<M> {
    /// Takes a number column of the model: an integer, `f32` or `f64`.
    pub fn make<T: NumberValue>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(column.name()),
            decimals: None,
            suffix: None,
            model: PhantomData,
        }
    }

    /// Digits shown after the decimal separator.
    #[must_use]
    pub fn decimals(mut self, decimals: u8) -> Self {
        self.decimals = Some(decimals);
        self
    }

    /// Unit after the number, such as `cái`.
    #[must_use]
    pub fn suffix(mut self, suffix: impl Into<String>) -> Self {
        self.suffix = Some(suffix.into());
        self
    }
}

impl<M> From<NumberColumn<M>> for TableColumn<M> {
    fn from(column: NumberColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        let kind = ColumnKind::Number {
            decimals: column.decimals,
            suffix: column.suffix,
            editable: None,
        };
        TableColumn::new(column.base.spec(name, kind, None))
    }
}
