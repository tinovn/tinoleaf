use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{EntryBase, InfolistEntry, entry_options};
use crate::schema::{BadgeOption, Color, EntryKind};

/// A read-only entry shown as a colored badge per value:
/// `BadgeEntry::make(Order::status).option("paid", "Đã thanh toán", Color::Success)`.
#[derive(Clone, Debug)]
pub struct BadgeEntry<M> {
    base: EntryBase,
    options: Vec<BadgeOption>,
    model: PhantomData<fn() -> M>,
}

entry_options!(BadgeEntry);

impl<M: Model> BadgeEntry<M> {
    /// Takes a column of any type; its values are matched as text against the options.
    pub fn make<T>(column: Column<M, T>) -> Self {
        Self {
            base: EntryBase::new(column.name()),
            options: Vec::new(),
            model: PhantomData,
        }
    }

    /// Shows the value `value` as a badge with text `label` in color `color`.
    #[must_use]
    pub fn option(mut self, value: impl Into<String>, label: impl Into<String>, color: Color) -> Self {
        self.options.push(BadgeOption {
            value: value.into(),
            label: label.into(),
            color,
        });
        self
    }
}

impl<M> From<BadgeEntry<M>> for InfolistEntry<M> {
    fn from(entry: BadgeEntry<M>) -> Self {
        let name = entry.base.column.to_owned();
        let kind = EntryKind::Badge { options: entry.options };
        InfolistEntry::new(entry.base.spec(name, kind, None))
    }
}
