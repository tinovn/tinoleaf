use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::{ColumnKind, EditableCellKind, EditableCellSpec};
use crate::value::IntegerValue;

/// A column shown as an amount of money: `MoneyColumn::make(Product::price)`, in VND unless
/// `currency(..)` says otherwise.
#[derive(Clone, Debug)]
pub struct MoneyColumn<M> {
    base: ColumnBase,
    currency: String,
    decimals: Option<u8>,
    editable: bool,
    model: PhantomData<fn() -> M>,
}

column_options!(MoneyColumn);

impl<M: Model> MoneyColumn<M> {
    /// Takes an integer column: VND in dong, other currencies in their smallest unit.
    pub fn make<T: IntegerValue>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(column.name()),
            currency: "VND".to_owned(),
            decimals: None,
            editable: false,
            model: PhantomData,
        }
    }

    /// ISO 4217 code, such as `USD`. Default `VND`.
    #[must_use]
    pub fn currency(mut self, currency: &str) -> Self {
        self.currency = currency.to_owned();
        self
    }

    /// Explicitly formats the column in Vietnamese đồng (`VND`, 0 decimals).
    #[must_use]
    pub fn vnd(self) -> Self {
        self.currency("VND")
    }

    /// Minor-unit digits of the currency: `2` when the value counts cents. Default 0, as for VND.
    #[must_use]
    pub fn decimals(mut self, decimals: u8) -> Self {
        self.decimals = Some(decimals);
        self
    }

    /// Enables inline cell editing via a controlled popover backed by `PATCH {path}/_records/{resource}/{key}/_cell`,
    /// inheriting `min`, `max`, `required`, and conditions from the matching `MoneyInput` in `Resource::form`.
    #[must_use]
    pub fn editable(mut self) -> Self {
        self.editable = true;
        self
    }
}

impl<M> From<MoneyColumn<M>> for TableColumn<M> {
    fn from(column: MoneyColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        let editable = column.editable.then_some(EditableCellSpec {
            kind: EditableCellKind::Money,
            required: false,
            min: None,
            max: None,
            step: None,
            max_length: None,
            options: None,
        });
        let kind = ColumnKind::Money {
            currency: column.currency,
            decimals: column.decimals,
            editable,
        };
        let mut spec = column.base.spec(name, kind, None);
        spec.editable = column.editable;
        TableColumn::new(spec)
    }
}
