//! Table filters, sent as `filter[name]=<value>`. Builders: `SelectFilter`, `TernaryFilter`.

use std::marker::PhantomData;

use laravel::model::{Column, Model};

use crate::column::Relation;
use crate::label::default_label;
use crate::schema::{self, Choice, FilterDisplay, FilterKind};
use crate::value::BoolValue;

/// A filter with what the server needs besides its schema.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct FilterSpec {
    pub(crate) schema: schema::Filter,
    /// Choices of a relationship `select` come from this relation, through the related resource.
    pub(crate) relation: Option<Relation>,
}

impl FilterSpec {
    /// The filter of model column `column`, with the default label when none was set.
    fn new(column: &'static str, label: Option<String>, kind: FilterKind, relation: Option<Relation>) -> Self {
        Self {
            schema: schema::Filter {
                name: column.to_owned(),
                label: label.unwrap_or_else(|| default_label(column)),
                kind,
            },
            relation,
        }
    }
}

/// A filter of a table of model `M`, as [`Table::filter`](crate::Table::filter) takes it. Every filter
/// builder converts into it.
#[derive(Clone, Debug)]
pub struct TableFilter<M> {
    pub(crate) spec: FilterSpec,
    model: PhantomData<fn() -> M>,
}

impl<M> TableFilter<M> {
    pub(crate) fn new(spec: FilterSpec) -> Self {
        Self {
            spec,
            model: PhantomData,
        }
    }
}

/// A filter keeping the rows whose column has the chosen value: `SelectFilter::make(Product::category_id)`.
#[derive(Clone, Debug)]
pub struct SelectFilter<M> {
    column: &'static str,
    label: Option<String>,
    options: Option<Vec<Choice>>,
    relation: Option<Relation>,
    searchable: bool,
    display: Option<FilterDisplay>,
    model: PhantomData<fn() -> M>,
}

impl<M: Model> SelectFilter<M> {
    /// Takes the model column the rows are filtered on.
    pub fn make<T>(column: Column<M, T>) -> Self {
        Self {
            column: column.name(),
            label: None,
            options: None,
            relation: None,
            searchable: false,
            display: None,
            model: PhantomData,
        }
    }

    /// Label of the filter. Default: from the column name (`category_id` → `Category`).
    #[must_use]
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = Some(label.into());
        self
    }

    /// Fixed choices as `(value, label)` pairs; replaces an earlier `relationship(..)`.
    #[must_use]
    pub fn options<I, V, L>(mut self, options: I) -> Self
    where
        I: IntoIterator<Item = (V, L)>,
        V: Into<String>,
        L: Into<String>,
    {
        let choices = options.into_iter().map(|(value, label)| Choice {
            value: value.into(),
            label: label.into(),
        });
        self.options = Some(choices.collect());
        self.relation = None;
        self
    }

    /// Choices are the records of the related model, shown by `title`:
    /// `.relationship(Category::name)`. Replaces earlier `options(..)`; the related model needs a resource
    /// in the panel.
    #[must_use]
    pub fn relationship<R: Model, V>(mut self, title: Column<R, V>) -> Self {
        self.relation = Some(Relation::new(self.column, title));
        self.options = None;
        self
    }

    /// Adds a search box to the list of choices.
    #[must_use]
    pub fn searchable(mut self) -> Self {
        self.searchable = true;
        self
    }

    /// Shows the choices as chips instead of a dropdown.
    #[must_use]
    pub fn chips(mut self) -> Self {
        self.display = Some(FilterDisplay::Chips);
        self
    }
}

impl<M> From<SelectFilter<M>> for TableFilter<M> {
    fn from(filter: SelectFilter<M>) -> Self {
        let kind = FilterKind::Select {
            options: filter.options,
            searchable: filter.searchable,
            display: filter.display,
        };
        TableFilter::new(FilterSpec::new(filter.column, filter.label, kind, filter.relation))
    }
}

/// A yes / no / any filter on a boolean column: `TernaryFilter::make(Product::visible)`.
#[derive(Clone, Debug)]
pub struct TernaryFilter<M> {
    column: &'static str,
    label: Option<String>,
    true_label: Option<String>,
    false_label: Option<String>,
    model: PhantomData<fn() -> M>,
}

impl<M: Model> TernaryFilter<M> {
    /// Takes a `bool` column.
    pub fn make<T: BoolValue>(column: Column<M, T>) -> Self {
        Self {
            column: column.name(),
            label: None,
            true_label: None,
            false_label: None,
            model: PhantomData,
        }
    }

    /// Label of the filter. Default: from the column name (`is_active` → `Is active`).
    #[must_use]
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = Some(label.into());
        self
    }

    /// Text of the choice keeping the rows where the column is true, such as `Đang hiện`.
    #[must_use]
    pub fn true_label(mut self, label: impl Into<String>) -> Self {
        self.true_label = Some(label.into());
        self
    }

    /// Text of the choice keeping the rows where the column is false, such as `Đang ẩn`.
    #[must_use]
    pub fn false_label(mut self, label: impl Into<String>) -> Self {
        self.false_label = Some(label.into());
        self
    }
}

impl<M> From<TernaryFilter<M>> for TableFilter<M> {
    fn from(filter: TernaryFilter<M>) -> Self {
        let kind = FilterKind::Ternary {
            true_label: filter.true_label,
            false_label: filter.false_label,
        };
        TableFilter::new(FilterSpec::new(filter.column, filter.label, kind, None))
    }
}
