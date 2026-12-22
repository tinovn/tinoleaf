use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::Value;

use super::{ActionField, FieldBase, FormField, Untyped, field_options, keep_on_create_another_option};
use crate::i18n::{json_invalid, json_too_large};
use crate::schema::{FieldKind, Locale};
use crate::value::{JsonStorage, JsonValue, MAX_JSON_BYTES};

/// A monospace JSON text field: `JsonInput::make(Product::specs).rows(8)`.
///
/// Accepts `serde_json::Value`, `laravel::db::Json<T>`, `String`, and their `Option`s.
/// Values are exchanged over HTTP as JSON text strings (at most 65536 UTF-8 bytes), validated on save,
/// stored in parsed/compact form, and returned formatted with 2-space indentation on read.
#[derive(Clone, Debug)]
pub struct JsonInput<M> {
    base: FieldBase,
    rows: Option<u8>,
    storage: JsonStorage,
    model: PhantomData<fn() -> M>,
}

field_options!(JsonInput);
keep_on_create_another_option!(JsonInput);

impl<M: Model> JsonInput<M> {
    /// Takes a JSON or text column (`serde_json::Value`, `laravel::db::Json<T>`, `String`, or `Option`).
    pub fn make<T: JsonValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            rows: None,
            storage: if T::IS_TEXT {
                JsonStorage::Text
            } else {
                JsonStorage::Value
            },
            model: PhantomData,
        }
    }
}

impl JsonInput<Untyped> {
    /// An untyped JSON text field for a custom action dialog: `JsonInput::make_untyped("payload")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            rows: None,
            storage: JsonStorage::Text,
            model: PhantomData,
        }
    }
}

impl<M> JsonInput<M> {
    /// Height of the editor in lines of text (`4..=30`, default 8). Checked at boot.
    #[must_use]
    pub fn rows(mut self, rows: u8) -> Self {
        self.rows = Some(rows);
        self
    }

    /// Initial JSON text on the create form (e.g. `"{}"`).
    #[must_use]
    pub fn default(mut self, value: impl Into<String>) -> Self {
        self.base.default = Some(Value::String(value.into()));
        self
    }
}

impl<M> From<JsonInput<M>> for FormField<M> {
    fn from(field: JsonInput<M>) -> Self {
        let mut spec = field.base.spec(FieldKind::Json { rows: field.rows }, None);
        spec.json_storage = Some(field.storage);
        FormField::new(spec)
    }
}

impl<M> From<JsonInput<M>> for ActionField {
    fn from(field: JsonInput<M>) -> Self {
        FormField::from(field).into()
    }
}

/// Validates and normalizes one submitted `JsonInput` value.
/// Returns `Ok(Value::Null)` for blank/null input, `Ok(parsed)` for `JsonStorage::Value`, or
/// `Ok(Value::String(compact))` for `JsonStorage::Text`.
pub(crate) fn parse_json_input(locale: Locale, storage: JsonStorage, submitted: &Value) -> Result<Value, String> {
    let raw = match submitted {
        Value::Null => return Ok(Value::Null),
        Value::String(text) => text.as_str(),
        _ => return Err(json_invalid(locale, 1, 1)),
    };
    if raw.len() > MAX_JSON_BYTES {
        return Err(json_too_large(locale).to_owned());
    }
    if raw.trim().is_empty() {
        return Ok(Value::Null);
    }
    let parsed: Value = serde_json::from_str(raw).map_err(|err| json_invalid(locale, err.line(), err.column()))?;
    match storage {
        JsonStorage::Value => Ok(parsed),
        JsonStorage::Text => {
            let compact = serde_json::to_string(&parsed).map_err(|_| json_invalid(locale, 1, 1))?;
            Ok(Value::String(compact))
        }
    }
}

/// Formats a stored JSON column value as a 2-space indented JSON string for `_records` and `_infolist`.
/// Null and empty text values stay `Value::Null`.
pub(crate) fn format_json_for_read(storage: JsonStorage, value: Value) -> Value {
    if value.is_null() {
        return Value::Null;
    }
    match storage {
        JsonStorage::Value => serde_json::to_string_pretty(&value)
            .map(Value::String)
            .unwrap_or(Value::Null),
        JsonStorage::Text => match value {
            Value::String(raw) => {
                if raw.trim().is_empty() {
                    return Value::Null;
                }
                match serde_json::from_str::<Value>(&raw) {
                    Ok(parsed) => serde_json::to_string_pretty(&parsed)
                        .map(Value::String)
                        .unwrap_or(Value::String(raw)),
                    Err(_) => Value::String(raw),
                }
            }
            other => serde_json::to_string_pretty(&other)
                .map(Value::String)
                .unwrap_or(Value::Null),
        },
    }
}
