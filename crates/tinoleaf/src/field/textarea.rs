use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::Value;

use super::{ActionField, FieldBase, FormField, Untyped, field_options};
use crate::schema::FieldKind;
use crate::value::TextValue;

/// A multi-line text field: `Textarea::make(Product::description).rows(5)`.
#[derive(Clone, Debug)]
pub struct Textarea<M> {
    base: FieldBase,
    max_length: Option<u32>,
    rows: Option<u8>,
    model: PhantomData<fn() -> M>,
}

field_options!(Textarea);

impl<M: Model> Textarea<M> {
    /// Takes a text column.
    pub fn make<T: TextValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            max_length: None,
            rows: None,
            model: PhantomData,
        }
    }
}

impl Textarea<Untyped> {
    /// An untyped multi-line text field for a custom action dialog: `Textarea::make_untyped("reason")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            max_length: None,
            rows: None,
            model: PhantomData,
        }
    }
}

impl<M> Textarea<M> {
    /// Longest value the field takes, in characters; keep it equal to the input type's rule.
    #[must_use]
    pub fn max_length(mut self, max_length: u32) -> Self {
        self.max_length = Some(max_length);
        self
    }

    /// Height of the field in lines of text.
    #[must_use]
    pub fn rows(mut self, rows: u8) -> Self {
        self.rows = Some(rows);
        self
    }

    /// Initial value on the create form.
    #[must_use]
    pub fn default(mut self, value: impl Into<String>) -> Self {
        self.base.default = Some(Value::String(value.into()));
        self
    }
}

impl<M> From<Textarea<M>> for FormField<M> {
    fn from(field: Textarea<M>) -> Self {
        let kind = FieldKind::Textarea {
            max_length: field.max_length,
            rows: field.rows,
            no_character_count: false,
        };
        FormField::new(field.base.spec(kind, None))
    }
}

impl<M> From<Textarea<M>> for ActionField {
    fn from(field: Textarea<M>) -> Self {
        FormField::from(field).into()
    }
}
