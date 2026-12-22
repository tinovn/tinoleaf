use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ActionField, FieldBase, FormField, Untyped, field_options};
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

impl DatePicker<Untyped> {
    /// An untyped calendar date field for a custom action dialog: `DatePicker::make_untyped("ship_on")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            model: PhantomData,
        }
    }
}

impl<M> From<DatePicker<M>> for FormField<M> {
    fn from(field: DatePicker<M>) -> Self {
        FormField::new(field.base.spec(FieldKind::Date { lunar: false }, None))
    }
}

impl<M> From<DatePicker<M>> for ActionField {
    fn from(field: DatePicker<M>) -> Self {
        FormField::from(field).into()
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

impl DateTimePicker<Untyped> {
    /// An untyped date-time field for a custom action dialog: `DateTimePicker::make_untyped("scheduled_at")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            model: PhantomData,
        }
    }
}

impl<M> From<DateTimePicker<M>> for FormField<M> {
    fn from(field: DateTimePicker<M>) -> Self {
        FormField::new(field.base.spec(FieldKind::Datetime { lunar: false }, None))
    }
}

impl<M> From<DateTimePicker<M>> for ActionField {
    fn from(field: DateTimePicker<M>) -> Self {
        FormField::from(field).into()
    }
}
