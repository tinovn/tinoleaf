use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ColumnBase, TableColumn, column_options};
use crate::schema::{ColumnKind, DateFormat, DatePart};
use crate::value::TemporalValue;

/// A column shown as a date (`civil::Date`) or a date and time in the panel time zone (`Timestamp`):
/// `DateColumn::make(Product::created_at)`.
#[derive(Clone, Debug)]
pub struct DateColumn<M> {
    base: ColumnBase,
    format: DateFormat,
    lunar: bool,
    part: Option<DatePart>,
    model: PhantomData<fn() -> M>,
}

column_options!(DateColumn);

impl<M: Model> DateColumn<M> {
    /// Takes a date or timestamp column; its type decides whether the time is shown.
    pub fn make<T: TemporalValue>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(&column),
            format: T::FORMAT,
            lunar: false,
            part: None,
            model: PhantomData,
        }
    }

    /// Appends the corresponding Vietnamese lunar date (`UTC+7`, e.g. `15/08 ÂL`) beneath the Gregorian date.
    #[must_use]
    pub fn lunar(mut self) -> Self {
        self.lunar = true;
        self
    }

    /// Shows only the date of a `Timestamp`, in the panel time zone. Sorting, filters, and CSV files keep the whole
    /// value.
    #[must_use]
    pub fn date_only(mut self) -> Self {
        self.part = Some(DatePart::Date);
        self
    }

    /// Shows only the time of a `Timestamp`, in the panel time zone, with the date and time on hover. Sorting,
    /// filters, and CSV files keep the whole value.
    #[must_use]
    pub fn time_only(mut self) -> Self {
        self.part = Some(DatePart::Time);
        self
    }
}

impl<M> From<DateColumn<M>> for TableColumn<M> {
    fn from(column: DateColumn<M>) -> Self {
        let name = column.base.column.to_owned();
        let kind = ColumnKind::Date {
            format: column.format,
            lunar: column.lunar,
            part: column.part,
        };
        TableColumn::new(column.base.spec(name, kind, None))
    }
}
