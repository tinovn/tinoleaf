//! Date-range table filter (`filter[name]=YYYY-MM-DD..YYYY-MM-DD`), supporting open bounds
//! (`from..`, `..to`), calendar validation, optional `min_date` / `max_date` bounds, and quick
//! presets in the renderer.

use std::marker::PhantomData;

use laravel::model::{Column, Model};
use laravel::time::civil::Date;

use super::{FilterEvaluator, FilterSpec, TableFilter};
use crate::schema::{DateFormat, FilterKind};
use crate::value::TemporalValue;

/// A date-range filter over a [`Date`] or [`laravel::time::Timestamp`] column:
///
/// ```ignore
/// DateRangeFilter::make(Order::placed_at)
///     .label("Ngày đặt")
///     .presets()
/// ```
#[derive(Clone, Debug)]
pub struct DateRangeFilter<M> {
    column: &'static str,
    format: DateFormat,
    label: Option<String>,
    default_from: Option<String>,
    default_to: Option<String>,
    min_date: Option<String>,
    max_date: Option<String>,
    presets: bool,
    model: PhantomData<fn() -> M>,
}

impl<M: Model> DateRangeFilter<M> {
    /// Creates a date-range filter on `column`. Pure `civil::Date` columns compare calendar dates;
    /// `Timestamp` columns convert `[from, to]` into `[from 00:00:00, (to + 1 day) 00:00:00)` in
    /// the panel's timezone.
    pub fn make<T: TemporalValue>(column: Column<M, T>) -> Self {
        Self {
            column: column.name(),
            format: T::FORMAT,
            label: None,
            default_from: None,
            default_to: None,
            min_date: None,
            max_date: None,
            presets: false,
            model: PhantomData,
        }
    }

    /// Display label shown on the filter button and active chip.
    #[must_use]
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = Some(label.into());
        self
    }

    /// Default lower bound (`YYYY-MM-DD`) applied when the page URL has no `filter[name]`.
    #[must_use]
    pub fn default_from(mut self, from: impl Into<String>) -> Self {
        self.default_from = Some(from.into());
        self
    }

    /// Default upper bound (`YYYY-MM-DD`) applied when the page URL has no `filter[name]`.
    #[must_use]
    pub fn default_to(mut self, to: impl Into<String>) -> Self {
        self.default_to = Some(to.into());
        self
    }

    /// Sets both default bounds (`from..to`, each `YYYY-MM-DD`). Checked at boot (`from <= to`).
    #[must_use]
    pub fn default_range(mut self, from: impl Into<String>, to: impl Into<String>) -> Self {
        self.default_from = Some(from.into());
        self.default_to = Some(to.into());
        self
    }

    /// Earliest selectable date (`YYYY-MM-DD`). Enforced by the date picker and server validation.
    #[must_use]
    pub fn min_date(mut self, min: impl Into<String>) -> Self {
        self.min_date = Some(min.into());
        self
    }

    /// Latest selectable date (`YYYY-MM-DD`). Enforced by the date picker and server validation.
    #[must_use]
    pub fn max_date(mut self, max: impl Into<String>) -> Self {
        self.max_date = Some(max.into());
        self
    }

    /// Enables quick date presets (*Hôm nay / 7 ngày / 30 ngày / Tháng này*) in the renderer.
    #[must_use]
    pub fn presets(mut self) -> Self {
        self.presets = true;
        self
    }
}

impl<M> From<DateRangeFilter<M>> for TableFilter<M> {
    fn from(filter: DateRangeFilter<M>) -> Self {
        let min_bound = filter.min_date.as_deref().and_then(parse_iso_date);
        let max_bound = filter.max_date.as_deref().and_then(parse_iso_date);
        let kind = FilterKind::DateRange {
            default_from: filter.default_from,
            default_to: filter.default_to,
            min_date: filter.min_date,
            max_date: filter.max_date,
            presets: filter.presets,
        };
        TableFilter::new(FilterSpec::new(
            filter.column,
            filter.label,
            kind,
            None,
            FilterEvaluator::DateRange {
                format: filter.format,
                min_date: min_bound,
                max_date: max_bound,
            },
        ))
    }
}

/// Parses a strict `YYYY-MM-DD` real calendar date (`2026-02-30` returns `None`).
pub(crate) fn parse_iso_date(raw: &str) -> Option<Date> {
    let bytes = raw.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    if !bytes[0..4].iter().all(u8::is_ascii_digit)
        || !bytes[5..7].iter().all(u8::is_ascii_digit)
        || !bytes[8..10].iter().all(u8::is_ascii_digit)
    {
        return None;
    }
    let year: i16 = raw[0..4].parse().ok()?;
    let month: i8 = raw[5..7].parse().ok()?;
    let day: i8 = raw[8..10].parse().ok()?;
    if !(1..=9999).contains(&year) || !(1..=12).contains(&month) {
        return None;
    }
    Date::new(year, month, day).ok()
}
