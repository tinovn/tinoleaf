use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{EntryBase, InfolistEntry, entry_color, entry_options};
use crate::schema::EntryKind;
use crate::value::IntegerValue;

/// A read-only entry shown as an amount of money: `MoneyEntry::make(Order::total)`, in VND unless
/// `currency(..)` says otherwise.
#[derive(Clone, Debug)]
pub struct MoneyEntry<M> {
    base: EntryBase,
    currency: String,
    decimals: Option<u8>,
    in_words: bool,
    model: PhantomData<fn() -> M>,
}

entry_options!(MoneyEntry);
entry_color!(MoneyEntry);

impl<M: Model> MoneyEntry<M> {
    /// Takes an integer column: VND in dong, other currencies in their smallest unit.
    pub fn make<T: IntegerValue>(column: Column<M, T>) -> Self {
        Self {
            base: EntryBase::new(column.name()),
            currency: "VND".to_owned(),
            decimals: None,
            in_words: false,
            model: PhantomData,
        }
    }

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

    /// Displays the amount written out in words beneath the formatted number.
    #[must_use]
    pub fn in_words(mut self) -> Self {
        self.in_words = true;
        self
    }
}

impl<M> From<MoneyEntry<M>> for InfolistEntry<M> {
    fn from(entry: MoneyEntry<M>) -> Self {
        let name = entry.base.column.to_owned();
        let kind = EntryKind::Money {
            currency: entry.currency,
            decimals: entry.decimals,
            in_words: entry.in_words,
        };
        InfolistEntry::new(entry.base.spec(name, kind, None))
    }
}
