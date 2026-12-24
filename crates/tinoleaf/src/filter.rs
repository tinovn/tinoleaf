//! Table filters (`filter[name]=<value>`) and sentence-based advanced filter builders (`?rules=`).
//! Builders: [`SelectFilter`], [`TernaryFilter`], [`DateRangeFilter`], [`MonthFilter`], and [`FilterField`].

pub(crate) mod advanced;
pub(crate) mod date_range;
pub(crate) mod month;
pub(crate) mod query;

pub use advanced::FilterField;
pub use date_range::DateRangeFilter;
pub use month::MonthFilter;

use std::marker::PhantomData;

use laravel::db::{Condition, Expr, IntoExpr};
use laravel::model::{Column, Model};
use laravel::time::civil::Date;
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::column::Relation;
use crate::label::default_label;
use crate::schema::{self, Choice, DateFormat, FilterDisplay, FilterKind};
use crate::value::BoolValue;

/// How a [`FilterSpec`] compiles a non-empty request parameter into a SQL [`Condition`].
#[derive(Clone, Debug)]
pub(crate) enum FilterEvaluator {
    Equals(fn(Expr, &str) -> Option<Condition>),
    DateRange {
        format: DateFormat,
        min_date: Option<Date>,
        max_date: Option<Date>,
    },
}

/// A filter with what the server needs besides its schema.
#[derive(Clone, Debug)]
pub(crate) struct FilterSpec {
    pub(crate) schema: schema::Filter,
    /// Choices of a relationship `select` come from this relation, through the related resource.
    pub(crate) relation: Option<Relation>,
    pub(crate) column: &'static str,
    pub(crate) evaluator: FilterEvaluator,
}

impl FilterSpec {
    /// The filter of model column `column`, with the default label when none was set.
    pub(crate) fn new(
        column: &'static str,
        label: Option<String>,
        kind: FilterKind,
        relation: Option<Relation>,
        evaluator: FilterEvaluator,
    ) -> Self {
        Self {
            column,
            evaluator,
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
    default: Option<String>,
    condition: fn(Expr, &str) -> Option<Condition>,
    model: PhantomData<fn() -> M>,
}

impl<M: Model> SelectFilter<M> {
    /// Takes the model column the rows are filtered on.
    pub fn make<T: DeserializeOwned + IntoExpr + 'static>(column: Column<M, T>) -> Self {
        Self {
            condition: equals::<T>,
            column: column.name(),
            label: None,
            options: None,
            relation: None,
            searchable: false,
            display: None,
            default: None,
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

    /// Initial choice applied by the renderer when the page URL has no `filter[name]`.
    /// When the filter has static `options(..)`, `value` must be one of them (checked at boot).
    #[must_use]
    pub fn default(mut self, value: impl Into<String>) -> Self {
        self.default = Some(value.into());
        self
    }
}

impl<M> From<SelectFilter<M>> for TableFilter<M> {
    fn from(filter: SelectFilter<M>) -> Self {
        let kind = FilterKind::Select {
            options: filter.options,
            searchable: filter.searchable,
            display: filter.display,
            default: filter.default,
        };
        TableFilter::new(FilterSpec::new(
            filter.column,
            filter.label,
            kind,
            filter.relation,
            FilterEvaluator::Equals(filter.condition),
        ))
    }
}

/// A yes / no / any filter on a boolean column: `TernaryFilter::make(Product::visible)`.
#[derive(Clone, Debug)]
pub struct TernaryFilter<M> {
    column: &'static str,
    label: Option<String>,
    true_label: Option<String>,
    false_label: Option<String>,
    default: Option<bool>,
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
            default: None,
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

    /// Initial state applied by the renderer when the page URL has no `filter[name]`.
    #[must_use]
    pub fn default(mut self, value: bool) -> Self {
        self.default = Some(value);
        self
    }
}

impl<M> From<TernaryFilter<M>> for TableFilter<M> {
    fn from(filter: TernaryFilter<M>) -> Self {
        let kind = FilterKind::Ternary {
            true_label: filter.true_label,
            false_label: filter.false_label,
            default: filter.default,
        };
        TableFilter::new(FilterSpec::new(
            filter.column,
            filter.label,
            kind,
            None,
            FilterEvaluator::Equals(equals::<bool>),
        ))
    }
}

/// `column = value`, with the value from the request read as `T`: as text first, then as JSON
/// (`"3"` for an integer column, `"true"` for a boolean one).
fn equals<T: DeserializeOwned + IntoExpr>(column: Expr, raw: &str) -> Option<Condition> {
    let value = serde_json::from_value::<T>(Value::String(raw.to_owned()))
        .or_else(|_| serde_json::from_str::<T>(raw))
        .ok()?;
    Some(column.eq(value))
}
