use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::{ColumnKind, EditableCellKind, EditableCellSpec, SummaryKind};
use crate::value::NumberValue;

/// A column shown as a number: `NumberColumn::make(Product::stock).suffix("cái")`.
#[derive(Clone, Debug)]
pub struct NumberColumn<M> {
    base: ColumnBase,
    decimals: Option<u8>,
    suffix: Option<String>,
    editable: bool,
    summaries: Vec<SummaryKind>,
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
            editable: false,
            summaries: Vec::new(),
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

    /// Enables inline cell editing via a controlled popover backed by `PATCH {path}/_records/{resource}/{key}/_cell`,
    /// inheriting `min`, `max`, `step`, `required`, and conditions from the matching `NumberInput` in `Resource::form`.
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
}

impl<M> From<NumberColumn<M>> for TableColumn<M> {
    fn from(column: NumberColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        let editable = column.editable.then_some(EditableCellSpec {
            kind: EditableCellKind::Number,
            required: false,
            min: None,
            max: None,
            step: None,
            max_length: None,
            options: None,
        });
        let kind = ColumnKind::Number {
            decimals: column.decimals,
            suffix: column.suffix,
            editable,
            summaries: column.summaries,
        };
        let mut spec = column.base.spec(name, kind, None);
        spec.editable = column.editable;
        TableColumn::new(spec)
    }
}
