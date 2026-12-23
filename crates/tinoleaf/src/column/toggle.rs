use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::{ColumnKind, EditableCellKind, EditableCellSpec};
use crate::value::BoolValue;

/// A column showing a boolean as an on/off switch, read-only unless [`editable`](Self::editable):
/// `ToggleColumn::make(Product::visible)`.
#[derive(Clone, Debug)]
pub struct ToggleColumn<M> {
    base: ColumnBase,
    editable: bool,
    model: PhantomData<fn() -> M>,
}

column_options!(ToggleColumn);

impl<M: Model> ToggleColumn<M> {
    /// Takes a `bool` column.
    pub fn make<T: BoolValue>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(column.name()),
            editable: false,
            model: PhantomData,
        }
    }

    /// Lets the user press the switch in the table (`schema/v1` 1.22): saved at once through
    /// `PATCH {path}/_records/{resource}/{key}/_cell`, inheriting `disabled_when` and `visible_when` from the
    /// matching `Toggle` field in `Resource::form`. Rows the user may not update keep the read-only switch.
    #[must_use]
    pub fn editable(mut self) -> Self {
        self.editable = true;
        self
    }
}

impl<M> From<ToggleColumn<M>> for TableColumn<M> {
    fn from(column: ToggleColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        let editable = column.editable.then_some(EditableCellSpec {
            kind: EditableCellKind::Toggle,
            required: false,
            min: None,
            max: None,
            step: None,
            max_length: None,
            options: None,
        });
        let mut spec = column.base.spec(name, ColumnKind::Toggle { editable }, None);
        spec.editable = column.editable;
        TableColumn::new(spec)
    }
}
