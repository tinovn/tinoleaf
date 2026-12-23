use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::{BadgeOption, Choice, Color, ColumnKind, EditableCellKind, EditableCellSpec};

/// A column shown as a colored badge per value:
/// `BadgeColumn::make(Order::status).option("paid", "Đã thanh toán", Color::Success)`.
#[derive(Clone, Debug)]
pub struct BadgeColumn<M> {
    base: ColumnBase,
    options: Vec<BadgeOption>,
    plain: bool,
    editable: bool,
    editable_options: Option<Vec<Choice>>,
    model: PhantomData<fn() -> M>,
}

column_options!(BadgeColumn);

impl<M: Model> BadgeColumn<M> {
    /// Takes a column of any type; its values are matched as text against the options.
    pub fn make<T>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(column.name()),
            options: Vec::new(),
            plain: false,
            editable: false,
            editable_options: None,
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

    /// Shows the label as plain text, without the badge and its color (`schema/v1` 1.22): for kinds, groups and
    /// cycles, which are not a status. Filters, inline editing and CSV exports work as with a badge.
    #[must_use]
    pub fn plain(mut self) -> Self {
        self.plain = true;
        self
    }

    /// Enables inline cell editing via a controlled select popover backed by
    /// `PATCH {path}/_records/{resource}/{key}/_cell`, inheriting static choices, `required`, and conditions
    /// from the matching `Select` or `Radio` field in `Resource::form`.
    #[must_use]
    pub fn editable(mut self) -> Self {
        self.editable = true;
        self
    }

    /// Restricts inline cell editing choices to `options` (a non-empty subset of the matching form field's
    /// static choices, verified at boot by `Panel::check`). Also enables `.editable()`.
    #[must_use]
    pub fn editable_options<I, V, L>(mut self, options: I) -> Self
    where
        I: IntoIterator<Item = (V, L)>,
        V: Into<String>,
        L: Into<String>,
    {
        self.editable = true;
        self.editable_options = Some(
            options
                .into_iter()
                .map(|(value, label)| Choice {
                    value: value.into(),
                    label: label.into(),
                })
                .collect(),
        );
        self
    }
}

impl<M> From<BadgeColumn<M>> for TableColumn<M> {
    fn from(column: BadgeColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        let editable = column.editable.then(|| EditableCellSpec {
            kind: EditableCellKind::Select,
            required: false,
            min: None,
            max: None,
            step: None,
            max_length: None,
            options: column.editable_options.clone().filter(|opts| !opts.is_empty()),
        });
        let kind = ColumnKind::Badge {
            options: column.options,
            editable,
            plain: column.plain,
        };
        let mut spec = column.base.spec(name, kind, None);
        spec.editable = column.editable;
        spec.editable_options = column.editable_options;
        TableColumn::new(spec)
    }
}
