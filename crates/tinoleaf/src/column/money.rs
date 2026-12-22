use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::{ColumnKind, EditableCellKind, EditableCellSpec, SummaryKind};
use crate::value::IntegerValue;

/// A column shown as an amount of money: `MoneyColumn::make(Product::price)`, in VND unless
/// `currency(..)` says otherwise.
#[derive(Clone, Debug)]
pub struct MoneyColumn<M> {
    base: ColumnBase,
    currency: String,
    decimals: Option<u8>,
    editable: bool,
    summaries: Vec<SummaryKind>,
    in_words: bool,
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
            summaries: Vec::new(),
            in_words: false,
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

    /// Adds one aggregate summary (`sum`, `avg`, `min`, or `max`) computed across all filtered records
    /// on the server and instantly over selected rows in the browser (`schema/v1` 1.17).
    #[must_use]
    pub fn summarize(mut self, kind: SummaryKind) -> Self {
        if !self.summaries.contains(&kind) {
            self.summaries.push(kind);
        }
        self
    }

    /// Summarizes the sum across all filtered records (and selected rows).
    #[must_use]
    pub fn sum(self) -> Self {
        self.summarize(SummaryKind::Sum)
    }

    /// Summarizes the arithmetic average across all filtered records (and selected rows).
    #[must_use]
    pub fn avg(self) -> Self {
        self.summarize(SummaryKind::Avg)
    }

    /// Summarizes the minimum value across all filtered records (and selected rows).
    #[must_use]
    pub fn min(self) -> Self {
        self.summarize(SummaryKind::Min)
    }

    /// Summarizes the maximum value across all filtered records (and selected rows).
    #[must_use]
    pub fn max(self) -> Self {
        self.summarize(SummaryKind::Max)
    }

    /// Displays the amount written out in words underneath the formatted number (or as a tooltip in compact density).
    #[must_use]
    pub fn in_words(mut self) -> Self {
        self.in_words = true;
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
            summaries: column.summaries,
            in_words: column.in_words,
        };
        let mut spec = column.base.spec(name, kind, None);
        spec.editable = column.editable;
        TableColumn::new(spec)
    }
}
