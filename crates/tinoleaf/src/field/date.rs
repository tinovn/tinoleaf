use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ActionField, FieldBase, FormField, Untyped, field_options, keep_on_create_another_option};
use crate::schema::FieldKind;
use crate::value::{DateTimeValue, DateValue};

/// A calendar date field, sent as `YYYY-MM-DD`: `DatePicker::make(Order::due_on)`.
#[derive(Clone, Debug)]
pub struct DatePicker<M> {
    base: FieldBase,
    lunar: bool,
    model: PhantomData<fn() -> M>,
}

field_options!(DatePicker);
keep_on_create_another_option!(DatePicker);

impl<M: Model> DatePicker<M> {
    /// Takes a `civil::Date` column.
    pub fn make<T: DateValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            lunar: false,
            model: PhantomData,
        }
    }
}

impl DatePicker<Untyped> {
    /// An untyped calendar date field for a custom action dialog: `DatePicker::make_untyped("ship_on")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            lunar: false,
            model: PhantomData,
        }
    }
}

impl<M> DatePicker<M> {
    /// Annotates calendar day cells with Vietnamese lunar dates (`UTC+7`) and displays the full lunar
    /// caption (`Ngày ... tháng ... năm ...`) below the input when a date is selected.
    #[must_use]
    pub fn lunar(mut self) -> Self {
        self.lunar = true;
        self
    }
}

impl<M> From<DatePicker<M>> for FormField<M> {
    fn from(field: DatePicker<M>) -> Self {
        FormField::new(field.base.spec(FieldKind::Date { lunar: field.lunar }, None))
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
    lunar: bool,
    model: PhantomData<fn() -> M>,
}

field_options!(DateTimePicker);
keep_on_create_another_option!(DateTimePicker);

impl<M: Model> DateTimePicker<M> {
    /// Takes a `Timestamp` column.
    pub fn make<T: DateTimeValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            lunar: false,
            model: PhantomData,
        }
    }
}

impl DateTimePicker<Untyped> {
    /// An untyped date-time field for a custom action dialog: `DateTimePicker::make_untyped("scheduled_at")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            lunar: false,
            model: PhantomData,
        }
    }
}

impl<M> DateTimePicker<M> {
    /// Annotates calendar day cells with Vietnamese lunar dates (`UTC+7`) and displays the full lunar
    /// caption (`Ngày ... tháng ... năm ...`) below the input when a timestamp is selected.
    #[must_use]
    pub fn lunar(mut self) -> Self {
        self.lunar = true;
        self
    }
}

impl<M> From<DateTimePicker<M>> for FormField<M> {
    fn from(field: DateTimePicker<M>) -> Self {
        FormField::new(field.base.spec(FieldKind::Datetime { lunar: field.lunar }, None))
    }
}

impl<M> From<DateTimePicker<M>> for ActionField {
    fn from(field: DateTimePicker<M>) -> Self {
        FormField::from(field).into()
    }
}
