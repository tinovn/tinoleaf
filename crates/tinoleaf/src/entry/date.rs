use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{EntryBase, InfolistEntry, entry_options};
use crate::schema::{DateFormat, EntryKind};
use crate::value::TemporalValue;

/// A read-only entry shown as a date (`civil::Date`) or a date and time in the panel time zone (`Timestamp`):
/// `DateEntry::make(Order::placed_at)`.
#[derive(Clone, Debug)]
pub struct DateEntry<M> {
    base: EntryBase,
    format: DateFormat,
    lunar: bool,
    model: PhantomData<fn() -> M>,
}

entry_options!(DateEntry);

impl<M: Model> DateEntry<M> {
    /// Takes a date or timestamp column; its type decides whether the time is shown.
    pub fn make<T: TemporalValue>(column: Column<M, T>) -> Self {
        Self {
            base: EntryBase::new(column.name()),
            format: T::FORMAT,
            lunar: false,
            model: PhantomData,
        }
    }

    /// Appends the corresponding Vietnamese lunar date (`UTC+7`) beneath the Gregorian date.
    #[must_use]
    pub fn lunar(mut self) -> Self {
        self.lunar = true;
        self
    }
}

impl<M> From<DateEntry<M>> for InfolistEntry<M> {
    fn from(entry: DateEntry<M>) -> Self {
        let name = entry.base.column.to_owned();
        let kind = EntryKind::Date {
            format: entry.format,
            lunar: entry.lunar,
        };
        InfolistEntry::new(entry.base.spec(name, kind, None))
    }
}
