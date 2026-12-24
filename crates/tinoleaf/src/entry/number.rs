use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{EntryBase, InfolistEntry, entry_color, entry_options};
use crate::schema::EntryKind;
use crate::value::NumberValue;

/// A read-only entry shown as a number: `NumberEntry::make(Order::items_count).suffix("món")`.
#[derive(Clone, Debug)]
pub struct NumberEntry<M> {
    base: EntryBase,
    decimals: Option<u8>,
    suffix: Option<String>,
    model: PhantomData<fn() -> M>,
}

entry_options!(NumberEntry);
entry_color!(NumberEntry);

impl<M: Model> NumberEntry<M> {
    /// Takes a number column of the model: an integer, `f32` or `f64`.
    pub fn make<T: NumberValue>(column: Column<M, T>) -> Self {
        Self {
            base: EntryBase::new(column.name()),
            decimals: None,
            suffix: None,
            model: PhantomData,
        }
    }

    /// Digits shown after the decimal separator.
    #[must_use]
    pub fn decimals(mut self, decimals: u8) -> Self {
        self.decimals = Some(decimals);
        self
    }

    /// Unit after the number, such as `món`.
    #[must_use]
    pub fn suffix(mut self, suffix: impl Into<String>) -> Self {
        self.suffix = Some(suffix.into());
        self
    }
}

impl<M> From<NumberEntry<M>> for InfolistEntry<M> {
    fn from(entry: NumberEntry<M>) -> Self {
        let name = entry.base.column.to_owned();
        let kind = EntryKind::Number {
            decimals: entry.decimals,
            suffix: entry.suffix,
        };
        InfolistEntry::new(entry.base.spec(name, kind, None))
    }
}
