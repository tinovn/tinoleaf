use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::{BadgeOption, Color, ColumnKind};

/// A column shown as a colored badge per value:
/// `BadgeColumn::make(Order::status).option("paid", "Đã thanh toán", Color::Success)`.
#[derive(Clone, Debug)]
pub struct BadgeColumn<M> {
    base: ColumnBase,
    options: Vec<BadgeOption>,
    model: PhantomData<fn() -> M>,
}

column_options!(BadgeColumn);

impl<M: Model> BadgeColumn<M> {
    /// Takes a column of any type; its values are matched as text against the options.
    pub fn make<T>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(column.name()),
            options: Vec::new(),
            model: PhantomData,
        }
    }

    /// Shows the value `value` as a badge with text `label` in color `color`.
    #[must_use]
    pub fn option(mut self, value: impl Into<String>, label: impl Into<String>, color: Color) -> Self {
        self.options.push(BadgeOption {
            value: value.into(),
            label: label.into(),
            color,
        });
        self
    }
}

impl<M> From<BadgeColumn<M>> for TableColumn<M> {
    fn from(column: BadgeColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        let kind = ColumnKind::Badge {
            options: column.options,
            editable: None,
        };
        TableColumn::new(column.base.spec(name, kind, None))
    }
}
