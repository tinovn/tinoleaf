//! Builders and auto-derivation for sentence-based advanced filter fields (`Table.advanced_filters`,
//! schema v1.15).

use std::fmt;
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::db::{Condition, Expr, IntoExpr};
use laravel::model::{Column, Model};
use serde::de::DeserializeOwned;
use serde_json::Value;

use super::{FilterEvaluator, FilterSpec};
use crate::column::{ColumnSpec, Relation};
use crate::commands::sensitive_fields;
use crate::label::default_label;
use crate::schema::{Choice, ColumnKind, DateFormat, FilterFieldKind, FilterFieldSpec, FilterKind};
use crate::value::{BoolValue, IntegerValue, NumberValue, TemporalValue, TextValue};

/// Custom typed equality/inequality matcher for [`FilterField::select`] columns whose SQL type may
/// be an enum, text, or integer.
pub(crate) type SelectMatcher = fn(Expr, &str, bool) -> Option<Condition>;

/// The application's own `contains` condition of a text field ([`FilterField::contains_using`]).
#[derive(Clone)]
pub(crate) struct ContainsUsing(pub(crate) Arc<dyn Fn(&str) -> Condition + Send + Sync>);

impl fmt::Debug for ContainsUsing {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("ContainsUsing")
    }
}

/// Server-side metadata for one allowed field in `Table.advanced_filters`.
#[derive(Clone, Debug)]
pub(crate) struct AdvancedFilterSpec {
    pub(crate) schema: FilterFieldSpec,
    pub(crate) column: &'static str,
    pub(crate) relation: Option<Relation>,
    pub(crate) temporal_format: Option<DateFormat>,
    pub(crate) select_matcher: Option<SelectMatcher>,
    pub(crate) contains_using: Option<ContainsUsing>,
}

/// Typed builder for an explicit field in [`Table::advanced_filter_field`](crate::Table::advanced_filter_field):
///
/// ```ignore
/// Table::make()
///     .advanced_filters()
///     .advanced_filter_field(FilterField::text(Order::note).label("Ghi chú"))
/// ```
#[derive(Clone, Debug)]
pub struct FilterField<M> {
    pub(crate) spec: AdvancedFilterSpec,
    model: PhantomData<fn() -> M>,
}

impl<M: Model> FilterField<M> {
    /// Text filter field supporting `eq`, `neq`, Vietnamese accent-insensitive `contains`,
    /// `is_empty`, and `is_not_empty`.
    pub fn text<T: TextValue>(column: Column<M, T>) -> Self {
        Self::from_parts(column.name(), FilterFieldKind::Text, None, None, None)
    }

    /// Related `belongs_to` text filter field evaluated against `TargetResource::query(user)` on
    /// `title` (gated by `TargetResource::can_view_any(user)`).
    pub fn belongs_to<FK, R: Model, V: 'static>(foreign_key: Column<M, FK>, title: Column<R, V>) -> Self {
        let relation = Relation::for_column(foreign_key.name(), title);
        Self::from_parts(foreign_key.name(), FilterFieldKind::Text, Some(relation), None, None)
    }

    /// Numeric filter field supporting `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`,
    /// `is_empty`, and `is_not_empty`.
    pub fn number<T: NumberValue>(column: Column<M, T>) -> Self {
        Self::from_parts(column.name(), FilterFieldKind::Number, None, None, None)
    }

    /// Monetary integer filter field (defaults to `"VND"`).
    pub fn money<T: IntegerValue>(column: Column<M, T>) -> Self {
        let mut field = Self::from_parts(column.name(), FilterFieldKind::Money, None, None, None);
        field.spec.schema.currency = Some("VND".to_owned());
        field
    }

    /// Date or timestamp filter field; timestamp columns use `panel.timezone` midnight boundaries.
    pub fn date<T: TemporalValue>(column: Column<M, T>) -> Self {
        Self::from_parts(column.name(), FilterFieldKind::Date, None, Some(T::FORMAT), None)
    }

    /// Fixed-choice select filter field (`eq`, `neq`, `is_empty`, `is_not_empty`). Add choices with
    /// [`Self::options`] or [`Self::option`].
    pub fn select<T: DeserializeOwned + IntoExpr + 'static>(column: Column<M, T>) -> Self {
        Self::from_parts(
            column.name(),
            FilterFieldKind::Select,
            None,
            None,
            Some(typed_select_match::<T>),
        )
    }

    /// Boolean filter field (`eq` `true` / `false`).
    pub fn boolean<T: BoolValue>(column: Column<M, T>) -> Self {
        Self::from_parts(column.name(), FilterFieldKind::Boolean, None, None, None)
    }

    fn from_parts(
        column: &'static str,
        kind: FilterFieldKind,
        relation: Option<Relation>,
        temporal_format: Option<DateFormat>,
        select_matcher: Option<SelectMatcher>,
    ) -> Self {
        Self {
            spec: AdvancedFilterSpec {
                schema: FilterFieldSpec {
                    name: column.to_owned(),
                    label: default_label(column),
                    kind,
                    currency: None,
                    options: None,
                },
                column,
                relation,
                temporal_format,
                select_matcher,
                contains_using: None,
            },
            model: PhantomData,
        }
    }

    /// Display label shown in the sentence filter builder and active filter chips.
    #[must_use]
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.spec.schema.label = label.into();
        self
    }

    /// Answers the `contains` operator of a [`Self::text`] field with your own condition instead of folding the
    /// column, so that a large table can use an index:
    ///
    /// ```ignore
    /// FilterField::text(Payment::content).contains_using(|text| {
    ///     raw!("payments.search_index @@ websearch_to_tsquery('simple', {text})")
    /// })
    /// ```
    ///
    /// `text` is trimmed, never empty, and at most 200 characters, with `%` and `_` as typed. The condition
    /// stands in a group of its own inside `R::query(user)`, also between rules joined by "or". The other
    /// operators stay as they are.
    #[must_use]
    pub fn contains_using<F, C>(mut self, condition: F) -> Self
    where
        F: Fn(&str) -> C + Send + Sync + 'static,
        C: Into<Condition>,
    {
        self.spec.contains_using = Some(ContainsUsing(Arc::new(move |text| condition(text).into())));
        self
    }

    /// ISO 4217 currency code (such as `"VND"` or `"USD"`) when `kind` is `money`.
    #[must_use]
    pub fn currency(mut self, currency: impl Into<String>) -> Self {
        if self.spec.schema.kind == FilterFieldKind::Money {
            self.spec.schema.currency = Some(currency.into());
        }
        self
    }

    /// Replaces the static `(value, label)` choices of a `select` filter field.
    #[must_use]
    pub fn options<I, V, L>(mut self, options: I) -> Self
    where
        I: IntoIterator<Item = (V, L)>,
        V: Into<String>,
        L: Into<String>,
    {
        if self.spec.schema.kind == FilterFieldKind::Select {
            self.spec.schema.options = Some(
                options
                    .into_iter()
                    .map(|(value, label)| Choice {
                        value: value.into(),
                        label: label.into(),
                    })
                    .collect(),
            );
        }
        self
    }

    /// Appends one `(value, label)` choice to a `select` filter field.
    #[must_use]
    pub fn option(mut self, value: impl Into<String>, label: impl Into<String>) -> Self {
        if self.spec.schema.kind == FilterFieldKind::Select {
            self.spec.schema.options.get_or_insert_with(Vec::new).push(Choice {
                value: value.into(),
                label: label.into(),
            });
        }
        self
    }
}

fn typed_select_match<T: DeserializeOwned + IntoExpr>(column: Expr, raw: &str, negate: bool) -> Option<Condition> {
    let parsed = serde_json::from_value::<T>(Value::String(raw.to_owned()))
        .or_else(|_| serde_json::from_str::<T>(raw))
        .ok()?;
    Some(if negate {
        column.clone().is_null() | column.ne(parsed)
    } else {
        column.eq(parsed)
    })
}

pub(crate) fn is_blocked_advanced_column(name: &str) -> bool {
    name == "deleted_at" || sensitive_fields::forbidden_in_global_search(name).is_some()
}

/// Auto-derives advanced filter fields from declared non-sensitive table `columns` and `filters`,
/// then merges `explicit` fields (replacing auto-derived entries of the same name in-place and
/// appending new ones).
pub(crate) fn resolve_advanced_filters(
    auto_derive: bool,
    columns: &[ColumnSpec],
    filters: &[FilterSpec],
    explicit: &[AdvancedFilterSpec],
) -> Vec<AdvancedFilterSpec> {
    let mut out: Vec<AdvancedFilterSpec> = Vec::new();
    if auto_derive {
        let masked_vn_id_sources: Vec<&'static str> = columns
            .iter()
            .filter(|col| col.mask == Some(crate::vn_rules::MaskMode::VnId))
            .map(|col| col.source)
            .collect();
        for col in columns {
            if is_blocked_advanced_column(col.source) || masked_vn_id_sources.contains(&col.source) {
                continue;
            }
            if out.iter().any(|item| item.column == col.source) {
                continue;
            }
            if let Some(derived) = derive_from_column(col, filters) {
                out.push(derived);
            }
        }
        for filter in filters {
            if is_blocked_advanced_column(filter.column) || masked_vn_id_sources.contains(&filter.column) {
                continue;
            }
            if out.iter().any(|item| item.column == filter.column) {
                continue;
            }
            if let Some(derived) = derive_from_filter(filter) {
                out.push(derived);
            }
        }
    }
    for exp in explicit {
        if auto_derive && let Some(pos) = out.iter().position(|item| item.schema.name == exp.schema.name) {
            out[pos] = exp.clone();
        } else {
            out.push(exp.clone());
        }
    }
    out
}

fn derive_from_column(col: &ColumnSpec, filters: &[FilterSpec]) -> Option<AdvancedFilterSpec> {
    let matching_filter = filters.iter().find(|f| f.column == col.source);
    match &col.schema.kind {
        ColumnKind::Image { .. } => None,
        ColumnKind::Text { .. } => {
            if let Some(rel) = &col.relation {
                if !rel.title_is_text {
                    return None;
                }
                return Some(AdvancedFilterSpec {
                    schema: FilterFieldSpec {
                        name: col.source.to_owned(),
                        label: col.schema.label.clone(),
                        kind: FilterFieldKind::Text,
                        currency: None,
                        options: None,
                    },
                    column: col.source,
                    relation: Some(rel.clone()),
                    temporal_format: None,
                    select_matcher: None,
                    contains_using: None,
                });
            }
            if let Some(FilterKind::Select {
                options: Some(options), ..
            }) = matching_filter.map(|f| &f.schema.kind)
                && !options.is_empty()
            {
                return Some(AdvancedFilterSpec {
                    schema: FilterFieldSpec {
                        name: col.source.to_owned(),
                        label: col.schema.label.clone(),
                        kind: FilterFieldKind::Select,
                        currency: None,
                        options: Some(options.clone()),
                    },
                    column: col.source,
                    relation: None,
                    temporal_format: None,
                    select_matcher: None,
                    contains_using: None,
                });
            }
            Some(AdvancedFilterSpec {
                schema: FilterFieldSpec {
                    name: col.source.to_owned(),
                    label: col.schema.label.clone(),
                    kind: FilterFieldKind::Text,
                    currency: None,
                    options: None,
                },
                column: col.source,
                relation: None,
                temporal_format: None,
                select_matcher: None,
                contains_using: None,
            })
        }
        ColumnKind::Number { .. } => Some(AdvancedFilterSpec {
            schema: FilterFieldSpec {
                name: col.source.to_owned(),
                label: col.schema.label.clone(),
                kind: FilterFieldKind::Number,
                currency: None,
                options: None,
            },
            column: col.source,
            relation: None,
            temporal_format: None,
            select_matcher: None,
            contains_using: None,
        }),
        ColumnKind::Money { currency, .. } => Some(AdvancedFilterSpec {
            schema: FilterFieldSpec {
                name: col.source.to_owned(),
                label: col.schema.label.clone(),
                kind: FilterFieldKind::Money,
                currency: Some(currency.clone()),
                options: None,
            },
            column: col.source,
            relation: None,
            temporal_format: None,
            select_matcher: None,
            contains_using: None,
        }),
        ColumnKind::Badge { options, .. } => {
            if options.is_empty() {
                return None;
            }
            Some(AdvancedFilterSpec {
                schema: FilterFieldSpec {
                    name: col.source.to_owned(),
                    label: col.schema.label.clone(),
                    kind: FilterFieldKind::Select,
                    currency: None,
                    options: Some(
                        options
                            .iter()
                            .map(|o| Choice {
                                value: o.value.clone(),
                                label: o.label.clone(),
                            })
                            .collect(),
                    ),
                },
                column: col.source,
                relation: None,
                temporal_format: None,
                select_matcher: None,
                contains_using: None,
            })
        }
        ColumnKind::Toggle { .. } => Some(AdvancedFilterSpec {
            schema: FilterFieldSpec {
                name: col.source.to_owned(),
                label: col.schema.label.clone(),
                kind: FilterFieldKind::Boolean,
                currency: None,
                options: None,
            },
            column: col.source,
            relation: None,
            temporal_format: None,
            select_matcher: None,
            contains_using: None,
        }),
        ColumnKind::Date { format, .. } => {
            let label = match matching_filter {
                Some(f) if matches!(f.schema.kind, FilterKind::DateRange { .. }) => f.schema.label.clone(),
                _ => col.schema.label.clone(),
            };
            Some(AdvancedFilterSpec {
                schema: FilterFieldSpec {
                    name: col.source.to_owned(),
                    label,
                    kind: FilterFieldKind::Date,
                    currency: None,
                    options: None,
                },
                column: col.source,
                relation: None,
                temporal_format: Some(*format),
                select_matcher: None,
                contains_using: None,
            })
        }
    }
}

fn derive_from_filter(filter: &FilterSpec) -> Option<AdvancedFilterSpec> {
    match &filter.schema.kind {
        FilterKind::Select {
            options: Some(options), ..
        } if !options.is_empty() => Some(AdvancedFilterSpec {
            schema: FilterFieldSpec {
                name: filter.column.to_owned(),
                label: filter.schema.label.clone(),
                kind: FilterFieldKind::Select,
                currency: None,
                options: Some(options.clone()),
            },
            column: filter.column,
            relation: None,
            temporal_format: None,
            select_matcher: None,
            contains_using: None,
        }),
        FilterKind::Select { options: None, .. } => {
            let rel = filter.relation.as_ref()?;
            if !rel.title_is_text {
                return None;
            }
            Some(AdvancedFilterSpec {
                schema: FilterFieldSpec {
                    name: filter.column.to_owned(),
                    label: filter.schema.label.clone(),
                    kind: FilterFieldKind::Text,
                    currency: None,
                    options: None,
                },
                column: filter.column,
                relation: Some(rel.clone()),
                temporal_format: None,
                select_matcher: None,
                contains_using: None,
            })
        }
        FilterKind::Ternary { .. } => Some(AdvancedFilterSpec {
            schema: FilterFieldSpec {
                name: filter.column.to_owned(),
                label: filter.schema.label.clone(),
                kind: FilterFieldKind::Boolean,
                currency: None,
                options: None,
            },
            column: filter.column,
            relation: None,
            temporal_format: None,
            select_matcher: None,
            contains_using: None,
        }),
        FilterKind::DateRange { .. } => {
            let format = match filter.evaluator {
                FilterEvaluator::DateRange { format, .. } => format,
                FilterEvaluator::Equals(_) => DateFormat::Date,
            };
            Some(AdvancedFilterSpec {
                schema: FilterFieldSpec {
                    name: filter.column.to_owned(),
                    label: filter.schema.label.clone(),
                    kind: FilterFieldKind::Date,
                    currency: None,
                    options: None,
                },
                column: filter.column,
                relation: None,
                temporal_format: Some(format),
                select_matcher: None,
                contains_using: None,
            })
        }
        FilterKind::Select { .. } | FilterKind::Month => None,
    }
}
