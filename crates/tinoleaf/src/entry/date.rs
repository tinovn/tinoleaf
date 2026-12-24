use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{EntryBase, InfolistEntry, entry_color, entry_options};
use crate::schema::{DateFormat, DatePart, EntryKind};
use crate::value::TemporalValue;

/// A read-only entry shown as a date (`civil::Date`) or a date and time in the panel time zone (`Timestamp`):
/// `DateEntry::make(Order::placed_at)`.
#[derive(Clone, Debug)]
pub struct DateEntry<M> {
    base: EntryBase,
    format: DateFormat,
    lunar: bool,
    part: Option<DatePart>,
    model: PhantomData<fn() -> M>,
}

entry_options!(DateEntry);
entry_color!(DateEntry);

impl<M: Model> DateEntry<M> {
    /// Takes a date or timestamp column; its type decides whether the time is shown.
    pub fn make<T: TemporalValue>(column: Column<M, T>) -> Self {
        Self {
            base: EntryBase::new(column.name()),
            format: T::FORMAT,
            lunar: false,
            part: None,
            model: PhantomData,
        }
    }

    /// Appends the corresponding Vietnamese lunar date (`UTC+7`) beneath the Gregorian date.
    #[must_use]
    pub fn lunar(mut self) -> Self {
        self.lunar = true;
        self
    }

    /// Shows only the date of a `Timestamp`, in the panel time zone.
    #[must_use]
    pub fn date_only(mut self) -> Self {
        self.part = Some(DatePart::Date);
        self
    }

    /// Shows only the time of a `Timestamp`, in the panel time zone, with the date and time on hover.
    #[must_use]
    pub fn time_only(mut self) -> Self {
        self.part = Some(DatePart::Time);
        self
    }
}

impl<M> From<DateEntry<M>> for InfolistEntry<M> {
    fn from(entry: DateEntry<M>) -> Self {
        let name = entry.base.column.to_owned();
        let kind = EntryKind::Date {
            format: entry.format,
            lunar: entry.lunar,
            part: entry.part,
        };
        InfolistEntry::new(entry.base.spec(name, kind, None))
    }
}
