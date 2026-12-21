//! Page-level dashboard period configuration (`DashboardPeriod`) and timezone-aware resolution
//! (`ResolvedPeriod`) for `GET {path}/_widgets/{id}` (`schema/v1` 1.14).

use std::collections::HashSet;

use laravel::time::civil::{self, Date};
use laravel::time::{Timestamp, ToSpan};
use laravel::validation::{InvalidInput, ValidationError};

use crate::i18n::Text;
use crate::schema::{DashboardPeriodSpec, Locale, PeriodPreset, PeriodPresetKind};

/// Default upper bound on custom date ranges to protect queries from multi-year scans.
pub const DEFAULT_MAX_PERIOD_DAYS: u16 = 366;

/// Hard schema upper bound on `DashboardPeriodSpec.max_days`.
pub const MAX_ALLOWED_PERIOD_DAYS: u16 = 731;

/// Maximum number of preset options allowed by `DashboardPeriodSpec.presets`.
const MAX_PERIOD_PRESETS: usize = 6;

/// Alias for [`PeriodPresetKind`] matching the ergonomic dashboard builder API.
pub type PeriodKind = PeriodPresetKind;

#[derive(Clone, Debug, PartialEq, Eq)]
struct PresetEntry {
    value: PeriodPresetKind,
    /// `None` resolves to the localized default label for `panel.locale`.
    label: Option<String>,
}

/// Page-level period picker configuration attached to a [`Panel`](crate::Panel) with
/// [`Panel::dashboard_period`](crate::Panel::dashboard_period).
///
/// ```ignore
/// Panel::make("admin")
///     .timezone("Asia/Ho_Chi_Minh")
///     .dashboard_period(
///         DashboardPeriod::standard()
///             .default_period(PeriodKind::Days30)
///             .allow_custom()
///             .allow_compare()
///             .max_days(366),
///     )
/// ```
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DashboardPeriod {
    presets: Vec<PresetEntry>,
    default_period: PeriodPresetKind,
    allow_custom: bool,
    allow_compare: bool,
    default_compare: bool,
    max_days: u16,
}

impl DashboardPeriod {
    /// Standard 4-preset period picker (`today`, `7d`, `30d`, `quarter`) with localized labels
    /// (`Hôm nay`, `7 ngày`, `30 ngày`, `Quý này` in Vietnamese; `Today`, `7 days`, `30 days`,
    /// `This quarter` in English), defaulting to `30d` and `max_days = 366`.
    #[must_use]
    pub fn standard() -> Self {
        Self {
            presets: vec![
                PresetEntry {
                    value: PeriodPresetKind::Today,
                    label: None,
                },
                PresetEntry {
                    value: PeriodPresetKind::Days7,
                    label: None,
                },
                PresetEntry {
                    value: PeriodPresetKind::Days30,
                    label: None,
                },
                PresetEntry {
                    value: PeriodPresetKind::Quarter,
                    label: None,
                },
            ],
            default_period: PeriodPresetKind::Days30,
            allow_custom: false,
            allow_compare: false,
            default_compare: false,
            max_days: DEFAULT_MAX_PERIOD_DAYS,
        }
    }

    /// Starts an empty period picker so you can add only the presets you need with [`Self::preset`].
    #[must_use]
    pub fn new() -> Self {
        Self {
            presets: Vec::new(),
            default_period: PeriodPresetKind::Days30,
            allow_custom: false,
            allow_compare: false,
            default_compare: false,
            max_days: DEFAULT_MAX_PERIOD_DAYS,
        }
    }

    /// Appends one selectable preset with a custom label.
    #[must_use]
    pub fn preset(mut self, value: PeriodPresetKind, label: impl Into<String>) -> Self {
        self.presets.push(PresetEntry {
            value,
            label: Some(label.into()),
        });
        self
    }

    /// Replaces the preset list with `(kind, label)` pairs.
    #[must_use]
    pub fn presets<I, L>(mut self, presets: I) -> Self
    where
        I: IntoIterator<Item = (PeriodPresetKind, L)>,
        L: Into<String>,
    {
        self.presets = presets
            .into_iter()
            .map(|(value, label)| PresetEntry {
                value,
                label: Some(label.into()),
            })
            .collect();
        self
    }

    /// Preset selected when the URL has no `?period=`; must appear in `presets`.
    #[must_use]
    pub fn default_period(mut self, value: PeriodPresetKind) -> Self {
        self.default_period = value;
        self
    }

    /// Allows `?period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD` ranges up to `max_days`.
    #[must_use]
    pub fn allow_custom(mut self) -> Self {
        self.allow_custom = true;
        self
    }

    /// Enables the `"So với kỳ trước"` comparison toggle (`?compare=1`).
    #[must_use]
    pub fn allow_compare(mut self) -> Self {
        self.allow_compare = true;
        self
    }

    /// Turns period comparison on by default when `?compare=` is omitted (requires [`Self::allow_compare`]).
    #[must_use]
    pub fn default_compare(mut self) -> Self {
        self.default_compare = true;
        self
    }

    /// Maximum inclusive number of days allowed for custom ranges (`1..=731`, default `366`).
    #[must_use]
    pub fn max_days(mut self, days: u16) -> Self {
        self.max_days = days;
        self
    }

    /// Boot-time checks run by `Panel::check`.
    pub(crate) fn check(&self) -> Result<(), String> {
        if self.presets.is_empty() || self.presets.len() > MAX_PERIOD_PRESETS {
            return Err(format!(
                "dashboard_period has {} presets; use 1 to {MAX_PERIOD_PRESETS}.",
                self.presets.len()
            ));
        }
        let mut seen = HashSet::with_capacity(self.presets.len());
        for entry in &self.presets {
            if !seen.insert(entry.value) {
                return Err(format!(
                    "dashboard_period: duplicate preset `{}`.",
                    entry.value.as_str()
                ));
            }
            if let Some(label) = &entry.label
                && label.trim().is_empty()
            {
                return Err(format!(
                    "dashboard_period: preset `{}` needs a non-empty label.",
                    entry.value.as_str()
                ));
            }
        }
        if !seen.contains(&self.default_period) {
            return Err(format!(
                "dashboard_period: default_period `{}` is not listed in `presets`.",
                self.default_period.as_str()
            ));
        }
        if !(1..=MAX_ALLOWED_PERIOD_DAYS).contains(&self.max_days) {
            return Err(format!(
                "dashboard_period: max_days({}) must be between 1 and {MAX_ALLOWED_PERIOD_DAYS}.",
                self.max_days
            ));
        }
        if self.default_compare && !self.allow_compare {
            return Err("dashboard_period: default_compare requires allow_compare.".to_owned());
        }
        Ok(())
    }

    /// Wire schema emitted on `Page.period` for `kind: "dashboard"`.
    pub(crate) fn schema(&self, locale: Locale) -> DashboardPeriodSpec {
        DashboardPeriodSpec {
            presets: self
                .presets
                .iter()
                .map(|entry| PeriodPreset {
                    value: entry.value,
                    label: entry
                        .label
                        .clone()
                        .unwrap_or_else(|| default_preset_label(entry.value, locale).to_owned()),
                })
                .collect(),
            default_period: self.default_period,
            allow_custom: self.allow_custom,
            allow_compare: self.allow_compare,
            default_compare: self.default_compare,
            max_days: Some(self.max_days),
        }
    }

    /// Validates query parameters and resolves `[start, end)` (plus optional previous period) at `laravel::now()`.
    pub(crate) fn resolve(
        &self,
        query: &PeriodQuery<'_>,
        timezone: &str,
        locale: Locale,
    ) -> laravel::Result<ResolvedPeriod> {
        self.resolve_at(query, timezone, locale, laravel::now().timestamp())
    }

    /// Same as [`Self::resolve`] with an explicit reference instant `now` (used by unit tests).
    pub fn resolve_at(
        &self,
        query: &PeriodQuery<'_>,
        timezone: &str,
        locale: Locale,
        now: Timestamp,
    ) -> laravel::Result<ResolvedPeriod> {
        let local_now = now.in_tz(timezone)?;
        let today = local_now.date();

        let compare = match query.compare.map(str::trim).filter(|s| !s.is_empty()) {
            None => self.default_compare && self.allow_compare,
            Some("1" | "true") => {
                if !self.allow_compare {
                    return Err(field_error("compare", Text::CompareNotAllowed.get(locale)));
                }
                true
            }
            Some("0" | "false") => false,
            Some(_) => {
                return Err(field_error("compare", Text::CompareNotAllowed.get(locale)));
            }
        };

        let raw_period = query.period.map(str::trim).filter(|s| !s.is_empty());
        let (preset, from_date, to_date) = match raw_period {
            None => {
                let (from, to) = preset_dates(self.default_period, today)?;
                (self.default_period.as_str().to_owned(), from, to)
            }
            Some("custom") => {
                if !self.allow_custom {
                    return Err(field_error("period", Text::CustomPeriodNotAllowed.get(locale)));
                }
                let from = parse_iso_date(query.from)
                    .ok_or_else(|| field_error("from", Text::PeriodDateRequired.get(locale)))?;
                let to =
                    parse_iso_date(query.to).ok_or_else(|| field_error("to", Text::PeriodDateRequired.get(locale)))?;
                if from > to {
                    return Err(field_error("to", Text::PeriodDateOrder.get(locale)));
                }
                let days = inclusive_days(from, to);
                if days > i64::from(self.max_days) {
                    let message = Text::PeriodMaxDays
                        .get(locale)
                        .replace(":max", &self.max_days.to_string());
                    return Err(field_error("to", message));
                }
                ("custom".to_owned(), from, to)
            }
            Some(value) => {
                let kind = PeriodPresetKind::from_str_value(value)
                    .ok_or_else(|| field_error("period", Text::UnknownPeriod.get(locale)))?;
                if !self.presets.iter().any(|entry| entry.value == kind) {
                    return Err(field_error("period", Text::UnknownPeriod.get(locale)));
                }
                let (from, to) = preset_dates(kind, today)?;
                (kind.as_str().to_owned(), from, to)
            }
        };

        let days = inclusive_days(from_date, to_date) as u32;
        let next_day = to_date.checked_add(1.day())?;
        let start = from_date.at(0, 0, 0, 0).in_tz(timezone)?.timestamp();
        let end = next_day.at(0, 0, 0, 0).in_tz(timezone)?.timestamp();

        let previous = if compare {
            let prev_from = from_date.checked_sub(i64::from(days).days())?;
            let prev_start = prev_from.at(0, 0, 0, 0).in_tz(timezone)?.timestamp();
            Some((prev_start, start))
        } else {
            None
        };

        Ok(ResolvedPeriod {
            preset,
            from: format_iso_date(from_date),
            to: format_iso_date(to_date),
            days,
            start,
            end,
            previous,
            compare,
        })
    }
}

impl Default for DashboardPeriod {
    fn default() -> Self {
        Self::standard()
    }
}

/// Raw period query parameters extracted from `GET {path}/_widgets/{id}`.
#[derive(Clone, Copy, Debug, Default)]
pub struct PeriodQuery<'a> {
    pub period: Option<&'a str>,
    pub from: Option<&'a str>,
    pub to: Option<&'a str>,
    pub compare: Option<&'a str>,
}

/// Normalized dashboard period passed into [`WidgetContext`](crate::WidgetContext) in UTC timestamps
/// whose boundaries align with local midnight in `panel.timezone`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ResolvedPeriod {
    /// Active preset key (`"today"`, `"7d"`, `"30d"`, `"quarter"`, `"year"`) or `"custom"`.
    pub preset: String,
    /// Inclusive local start date (`YYYY-MM-DD`) in `panel.timezone`.
    pub from: String,
    /// Inclusive local end date (`YYYY-MM-DD`) in `panel.timezone`.
    pub to: String,
    /// Inclusive number of calendar days (`>= 1`).
    pub days: u32,
    /// Inclusive UTC start instant (`00:00:00` of `from` in `panel.timezone`).
    pub start: Timestamp,
    /// Exclusive UTC end instant (`00:00:00` of `to + 1 day` in `panel.timezone`).
    pub end: Timestamp,
    /// Immediately preceding comparison window `[prev_start, prev_end)` of the exact same day count,
    /// with `prev_end == start`, present when `compare` is enabled.
    pub previous: Option<(Timestamp, Timestamp)>,
    /// Whether `"So với kỳ trước"` comparison is active for this request.
    pub compare: bool,
}

impl ResolvedPeriod {
    /// Start instant of the comparison window when `compare` is active.
    #[must_use]
    pub fn previous_start(&self) -> Option<Timestamp> {
        self.previous.map(|(start, _)| start)
    }

    /// Exclusive end instant of the comparison window when `compare` is active.
    #[must_use]
    pub fn previous_end(&self) -> Option<Timestamp> {
        self.previous.map(|(_, end)| end)
    }
}

/// Localized default label for a built-in period preset.
pub(crate) fn default_preset_label(kind: PeriodPresetKind, locale: Locale) -> &'static str {
    match (kind, locale) {
        (PeriodPresetKind::Today, Locale::Vi) => "Hôm nay",
        (PeriodPresetKind::Today, Locale::En) => "Today",
        (PeriodPresetKind::Days7, Locale::Vi) => "7 ngày",
        (PeriodPresetKind::Days7, Locale::En) => "7 days",
        (PeriodPresetKind::Days30, Locale::Vi) => "30 ngày",
        (PeriodPresetKind::Days30, Locale::En) => "30 days",
        (PeriodPresetKind::Quarter, Locale::Vi) => "Quý này",
        (PeriodPresetKind::Quarter, Locale::En) => "This quarter",
        (PeriodPresetKind::Year, Locale::Vi) => "Năm nay",
        (PeriodPresetKind::Year, Locale::En) => "This year",
    }
}

fn preset_dates(kind: PeriodPresetKind, today: Date) -> laravel::Result<(Date, Date)> {
    let from = match kind {
        PeriodPresetKind::Today => today,
        PeriodPresetKind::Days7 => today.checked_sub(6.days())?,
        PeriodPresetKind::Days30 => today.checked_sub(29.days())?,
        PeriodPresetKind::Quarter => {
            let quarter_month = ((today.month() - 1) / 3) * 3 + 1;
            civil::date(today.year(), quarter_month, 1)
        }
        PeriodPresetKind::Year => civil::date(today.year(), 1, 1),
    };
    Ok((from, today))
}

fn parse_iso_date(raw: Option<&str>) -> Option<Date> {
    let text = raw?.trim();
    let bytes = text.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    if !bytes[0..4].iter().all(u8::is_ascii_digit)
        || !bytes[5..7].iter().all(u8::is_ascii_digit)
        || !bytes[8..10].iter().all(u8::is_ascii_digit)
    {
        return None;
    }
    let year: i16 = text[0..4].parse().ok()?;
    let month: i8 = text[5..7].parse().ok()?;
    let day: i8 = text[8..10].parse().ok()?;
    if !(1..=9999).contains(&year) || !(1..=12).contains(&month) {
        return None;
    }
    Date::new(year, month, day).ok()
}

fn format_iso_date(date: Date) -> String {
    format!("{:04}-{:02}-{:02}", date.year(), date.month(), date.day())
}

/// Exact inclusive number of calendar days between `from` and `to` (`from <= to`).
fn inclusive_days(from: Date, to: Date) -> i64 {
    days_from_civil(i64::from(to.year()), i64::from(to.month()), i64::from(to.day()))
        - days_from_civil(i64::from(from.year()), i64::from(from.month()), i64::from(from.day()))
        + 1
}

/// Days since 1970-01-01 using Howard Hinnant's civil calendar algorithm.
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = year - i64::from(month <= 2);
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let m = month + if month > 2 { -3 } else { 9 };
    let doy = (153 * m + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn field_error(field: &'static str, message: impl Into<String>) -> laravel::Error {
    ValidationError::Invalid(InvalidInput::new().with(field, message.into())).into()
}
