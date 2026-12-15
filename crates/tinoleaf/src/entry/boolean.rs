use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{EntryBase, InfolistEntry, entry_options};
use crate::schema::EntryKind;
use crate::value::BoolValue;

/// A read-only entry showing a boolean value with optional custom labels:
/// `BooleanEntry::make(Product::is_visible).true_label("Đang hiện").false_label("Đang ẩn")`.
#[derive(Clone, Debug)]
pub struct BooleanEntry<M> {
    base: EntryBase,
    true_label: Option<String>,
    false_label: Option<String>,
    model: PhantomData<fn() -> M>,
}

entry_options!(BooleanEntry);

impl<M: Model> BooleanEntry<M> {
    /// Takes a `bool` column.
    pub fn make<T: BoolValue>(column: Column<M, T>) -> Self {
        Self {
            base: EntryBase::new(column.name()),
            true_label: None,
            false_label: None,
            model: PhantomData,
        }
    }

    /// Label shown when the value is `true`. Default: renderer localized "Có" / "Yes".
    #[must_use]
    pub fn true_label(mut self, label: impl Into<String>) -> Self {
        self.true_label = Some(label.into());
        self
    }

    /// Label shown when the value is `false`. Default: renderer localized "Không" / "No".
    #[must_use]
    pub fn false_label(mut self, label: impl Into<String>) -> Self {
        self.false_label = Some(label.into());
        self
    }
}

impl<M> From<BooleanEntry<M>> for InfolistEntry<M> {
    fn from(entry: BooleanEntry<M>) -> Self {
        let name = entry.base.column.to_owned();
        let kind = EntryKind::Boolean {
            true_label: entry.true_label,
            false_label: entry.false_label,
        };
        InfolistEntry::new(entry.base.spec(name, kind, None))
    }
}
