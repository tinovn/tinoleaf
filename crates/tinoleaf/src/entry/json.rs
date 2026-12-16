use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{EntryBase, InfolistEntry, entry_options};
use crate::schema::EntryKind;
use crate::value::{JsonStorage, JsonValue};

/// A read-only formatted JSON entry shown in a monospace block:
/// `JsonEntry::make(Product::specs).label("Thuộc tính kỹ thuật").column_span_full()`.
#[derive(Clone, Debug)]
pub struct JsonEntry<M> {
    base: EntryBase,
    placeholder: Option<String>,
    storage: JsonStorage,
    model: PhantomData<fn() -> M>,
}

entry_options!(JsonEntry);

impl<M: Model> JsonEntry<M> {
    /// Takes a JSON or text column (`serde_json::Value`, `laravel::db::Json<T>`, `String`, or `Option`).
    pub fn make<T: JsonValue>(column: Column<M, T>) -> Self {
        Self {
            base: EntryBase::new(column.name()),
            placeholder: None,
            storage: if T::IS_TEXT {
                JsonStorage::Text
            } else {
                JsonStorage::Value
            },
            model: PhantomData,
        }
    }

    /// Fallback text shown when the column value is null or empty.
    #[must_use]
    pub fn placeholder(mut self, placeholder: impl Into<String>) -> Self {
        self.placeholder = Some(placeholder.into());
        self
    }
}

impl<M> From<JsonEntry<M>> for InfolistEntry<M> {
    fn from(entry: JsonEntry<M>) -> Self {
        let name = entry.base.column.to_owned();
        let kind = EntryKind::Json {
            placeholder: entry.placeholder,
        };
        let mut spec = entry.base.spec(name, kind, None);
        spec.json_storage = Some(entry.storage);
        InfolistEntry::new(spec)
    }
}
