use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{FieldBase, FormField, field_options};
use crate::schema::FieldKind;
use crate::value::{DateTimeValue, DateValue};

/// A calendar date field, sent as `YYYY-MM-DD`: `DatePicker::make(Order::due_on)`.
#[derive(Clone, Debug)]
pub struct DatePicker<M> {
    base: FieldBase,
    model: PhantomData<fn() -> M>,
}

field_options!(DatePicker);

impl<M: Model> DatePicker<M> {
    /// Takes a `civil::Date` column.
    pub fn make<T: DateValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            model: PhantomData,
        }
    }
}

impl<M> From<DatePicker<M>> for FormField<M> {
    fn from(field: DatePicker<M>) -> Self {
        FormField::new(field.base.spec(FieldKind::Date, None))
    }
}

/// A date and time field in the panel time zone, sent as RFC 3339:
/// `DateTimePicker::make(Product::published_at)`.
#[derive(Clone, Debug)]
pub struct DateTimePicker<M> {
    base: FieldBase,
    model: PhantomData<fn() -> M>,
}

field_options!(DateTimePicker);

impl<M: Model> DateTimePicker<M> {
    /// Takes a `Timestamp` column.
    pub fn make<T: DateTimeValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            model: PhantomData,
        }
    }
}

impl<M> From<DateTimePicker<M>> for FormField<M> {
    fn from(field: DateTimePicker<M>) -> Self {
        FormField::new(field.base.spec(FieldKind::Datetime, None))
    }
}
