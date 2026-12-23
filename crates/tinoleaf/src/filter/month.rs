//! Month table filter (`filter[name]=YYYY-MM`) over a text column that stores months as `2026-11`.

use std::marker::PhantomData;

use laravel::db::{Condition, Expr, IntoExpr};
use laravel::model::{Column, Model};
use serde::de::DeserializeOwned;

use super::{FilterEvaluator, FilterSpec, TableFilter, equals};
use crate::schema::FilterKind;

/// A filter keeping the rows of one month, chosen in a month picker: `MonthFilter::make(Payslip::month)`. The column is
/// text holding `YYYY-MM`, as [`TextColumn::month`](crate::TextColumn::month) shows it.
#[derive(Clone, Debug)]
pub struct MonthFilter<M> {
    column: &'static str,
    label: Option<String>,
    condition: fn(Expr, &str) -> Option<Condition>,
    model: PhantomData<fn() -> M>,
}

impl<M: Model> MonthFilter<M> {
    /// Takes the text column the rows are filtered on.
    pub fn make<T: DeserializeOwned + IntoExpr + 'static>(column: Column<M, T>) -> Self {
        Self {
            column: column.name(),
            label: None,
            condition: |column, raw| parse_month(raw).and_then(|_| equals::<T>(column, raw)),
            model: PhantomData,
        }
    }

    /// Label of the filter. Default: from the column name.
    #[must_use]
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = Some(label.into());
        self
    }
}

impl<M> From<MonthFilter<M>> for TableFilter<M> {
    fn from(filter: MonthFilter<M>) -> Self {
        TableFilter::new(FilterSpec::new(
            filter.column,
            filter.label,
            FilterKind::Month,
            None,
            FilterEvaluator::Equals(filter.condition),
        ))
    }
}

/// `2026-11` as its year and month; anything else is no month.
pub(crate) fn parse_month(raw: &str) -> Option<(&str, u8)> {
    let (year, month) = raw.split_once('-')?;
    let digits = |part: &str, len: usize| part.len() == len && part.bytes().all(|b| b.is_ascii_digit());
    if !digits(year, 4) || !digits(month, 2) {
        return None;
    }
    let number = month.parse().ok()?;
    (1..=12).contains(&number).then_some((year, number))
}

#[cfg(test)]
mod tests {
    use super::parse_month;

    #[test]
    fn only_real_months_parse() {
        assert_eq!(parse_month("2026-11"), Some(("2026", 11)));
        for raw in [
            "",
            "2026",
            "2026-13",
            "2026-00",
            "2026-1",
            "26-11",
            "2026-11-01",
            "+026-11",
            "2026-1a",
        ] {
            assert_eq!(parse_month(raw), None, "{raw}");
        }
    }
}
