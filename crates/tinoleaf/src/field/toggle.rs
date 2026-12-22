use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::Value;

use super::{ActionField, FieldBase, FormField, Untyped, field_options, keep_on_create_another_option};
use crate::schema::FieldKind;
use crate::value::BoolValue;

/// An on/off switch: `Toggle::make(Product::visible).default(true)`.
#[derive(Clone, Debug)]
pub struct Toggle<M> {
    base: FieldBase,
    model: PhantomData<fn() -> M>,
}

field_options!(Toggle);
keep_on_create_another_option!(Toggle);

impl<M: Model> Toggle<M> {
    /// Takes a `bool` column.
    pub fn make<T: BoolValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            model: PhantomData,
        }
    }
}

impl Toggle<Untyped> {
    /// An untyped switch field for a custom action dialog: `Toggle::make_untyped("restock")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            model: PhantomData,
        }
    }
}

impl<M> Toggle<M> {
    /// Initial value on the create form.
    #[must_use]
    pub fn default(mut self, value: bool) -> Self {
        self.base.default = Some(Value::Bool(value));
        self
    }
}

impl<M> From<Toggle<M>> for FormField<M> {
    fn from(field: Toggle<M>) -> Self {
        FormField::new(field.base.spec(FieldKind::Toggle, None))
    }
}

impl<M> From<Toggle<M>> for ActionField {
    fn from(field: Toggle<M>) -> Self {
        FormField::from(field).into()
    }
}
