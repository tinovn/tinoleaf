use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::{Number, Value};

use super::{ActionField, FieldBase, FormField, Untyped, field_options, keep_on_create_another_option};
use crate::schema::FieldKind;
use crate::value::{NumberLiteral, NumberValue};

/// A number field: `NumberInput::make(Product::stock).min(0).step(1).suffix("cái")`.
#[derive(Clone, Debug)]
pub struct NumberInput<M> {
    base: FieldBase,
    min: Option<Number>,
    max: Option<Number>,
    step: Option<Number>,
    suffix: Option<String>,
    model: PhantomData<fn() -> M>,
}

field_options!(NumberInput);
keep_on_create_another_option!(NumberInput);

impl<M: Model> NumberInput<M> {
    /// Takes a number column: an integer, `f32` or `f64`.
    pub fn make<T: NumberValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            min: None,
            max: None,
            step: None,
            suffix: None,
            model: PhantomData,
        }
    }
}

impl NumberInput<Untyped> {
    /// An untyped number field for a custom action dialog: `NumberInput::make_untyped("quantity")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            min: None,
            max: None,
            step: None,
            suffix: None,
            model: PhantomData,
        }
    }
}

impl<M> NumberInput<M> {
    /// Smallest value the field takes; keep it equal to the input type's rule.
    #[must_use]
    pub fn min(mut self, min: impl NumberLiteral) -> Self {
        self.min = Some(min.to_json());
        self
    }

    /// Largest value the field takes; keep it equal to the input type's rule.
    #[must_use]
    pub fn max(mut self, max: impl NumberLiteral) -> Self {
        self.max = Some(max.to_json());
        self
    }

    /// Amount the arrows add or take away, such as `1` or `0.5`.
    #[must_use]
    pub fn step(mut self, step: impl NumberLiteral) -> Self {
        self.step = Some(step.to_json());
        self
    }

    /// Unit after the value, such as `cái`.
    #[must_use]
    pub fn suffix(mut self, suffix: impl Into<String>) -> Self {
        self.suffix = Some(suffix.into());
        self
    }

    /// Initial value on the create form.
    #[must_use]
    pub fn default(mut self, value: impl NumberLiteral) -> Self {
        self.base.default = Some(Value::Number(value.to_json()));
        self
    }
}

impl<M> From<NumberInput<M>> for FormField<M> {
    fn from(field: NumberInput<M>) -> Self {
        let kind = FieldKind::Number {
            min: field.min,
            max: field.max,
            step: field.step,
            suffix: field.suffix,
        };
        FormField::new(field.base.spec(kind, None))
    }
}

impl<M> From<NumberInput<M>> for ActionField {
    fn from(field: NumberInput<M>) -> Self {
        FormField::from(field).into()
    }
}
