use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::Value;

use super::{ActionField, FieldBase, FormField, Untyped, field_options, keep_on_create_another_option};
use crate::schema::FieldKind;
use crate::value::IntegerValue;

/// An amount of money: `MoneyInput::make(Product::price)`, in VND unless `currency(..)` says otherwise,
/// and at least 0 unless `min(..)` says otherwise.
#[derive(Clone, Debug)]
pub struct MoneyInput<M> {
    base: FieldBase,
    currency: String,
    decimals: Option<u8>,
    min: Option<i64>,
    max: Option<i64>,
    in_words: bool,
    model: PhantomData<fn() -> M>,
}

field_options!(MoneyInput);
keep_on_create_another_option!(MoneyInput);

impl<M: Model> MoneyInput<M> {
    /// Takes an integer column: VND in dong, other currencies in their smallest unit.
    pub fn make<T: IntegerValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            currency: "VND".to_owned(),
            decimals: None,
            min: Some(0),
            max: None,
            in_words: false,
            model: PhantomData,
        }
    }
}

impl MoneyInput<Untyped> {
    /// An untyped money field for a custom action dialog: `MoneyInput::make_untyped("refund_amount")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            currency: "VND".to_owned(),
            decimals: None,
            min: Some(0),
            max: None,
            in_words: false,
            model: PhantomData,
        }
    }
}

impl<M> MoneyInput<M> {
    /// ISO 4217 code, such as `USD`. Default `VND`.
    #[must_use]
    pub fn currency(mut self, currency: &str) -> Self {
        self.currency = currency.to_owned();
        self
    }

    /// Minor-unit digits of the currency: `2` when the value counts cents. Default 0, as for VND.
    #[must_use]
    pub fn decimals(mut self, decimals: u8) -> Self {
        self.decimals = Some(decimals);
        self
    }

    /// Smallest value the field takes, in the stored unit (default 0); keep it equal to the input type's
    /// rule.
    #[must_use]
    pub fn min(mut self, min: i64) -> Self {
        self.min = Some(min);
        self
    }

    /// Largest value the field takes, in the stored unit; keep it equal to the input type's rule.
    #[must_use]
    pub fn max(mut self, max: i64) -> Self {
        self.max = Some(max);
        self
    }

    /// Initial value on the create form, in the stored unit.
    #[must_use]
    pub fn default(mut self, value: i64) -> Self {
        self.base.default = Some(Value::from(value));
        self
    }

    /// Displays the live amount written out in words underneath the input as the user types.
    #[must_use]
    pub fn in_words(mut self) -> Self {
        self.in_words = true;
        self
    }
}

impl<M> From<MoneyInput<M>> for FormField<M> {
    fn from(field: MoneyInput<M>) -> Self {
        let kind = FieldKind::Money {
            currency: field.currency,
            decimals: field.decimals,
            min: field.min,
            max: field.max,
            in_words: field.in_words,
        };
        FormField::new(field.base.spec(kind, None))
    }
}

impl<M> From<MoneyInput<M>> for ActionField {
    fn from(field: MoneyInput<M>) -> Self {
        FormField::from(field).into()
    }
}
