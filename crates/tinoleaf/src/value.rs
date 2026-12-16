//! Kinds of model value a builder accepts, so that a column of the wrong type fails `cargo build`
//! (`MoneyColumn` on a `String`, `Toggle` on an `i64`, `TagsInput` on an `i64`). `Option<T>` is
//! accepted wherever `T` is. Also provides pure array-field value helpers (`FieldValue`,
//! `parse_string_list`, `serialize_string_list`, `validate_string_list`) shared with HTTP handlers.

use std::fmt;

use laravel::db::{IntoExpr, Json};
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde_json::Value;

use crate::schema::DateFormat;

/// Hard upper bound on elements in any string-array form field (`schema/v1/http-contract.md` §1).
pub const MAX_ARRAY_ITEMS: usize = 100;

/// Maximum UTF-8 byte length accepted for a `JsonInput` field value (`schema/v1/http-contract.md` §4).
pub const MAX_JSON_BYTES: usize = 65_536;

/// How a model column stores a JSON field value.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum JsonStorage {
    /// Stored as structured JSON (`serde_json::Value`, `laravel::db::Json<T>`, or `Option` thereof).
    Value,
    /// Stored as serialized JSON text (`String` or `Option<String>`).
    Text,
}

mod sealed {
    pub trait Sealed {}
}

/// Text: `String`.
pub trait TextValue: sealed::Sealed {}

/// Any number: integers, `f32`, `f64`.
pub trait NumberValue: sealed::Sealed {}

/// Whole numbers, as money is stored (VND in dong, other currencies in their smallest unit).
pub trait IntegerValue: NumberValue {}

/// `bool`.
pub trait BoolValue: sealed::Sealed {}

/// A list of strings stored as JSON (`Vec<String>` or `laravel::db::Json<Vec<String>>`).
/// For `MultiSelect`, `CheckboxList` and `TagsInput`.
pub trait StringListValue: sealed::Sealed {}

/// Paths of kept files: `String` or `Option<String>` for one file, a list of strings for several. For
/// `FileUpload`, `ImageColumn` and `ImageEntry`.
pub trait FileValue: sealed::Sealed {}

/// A JSON column: `serde_json::Value`, `laravel::db::Json<T>`, or `String` (and their `Option`s).
/// For `JsonInput` and `JsonEntry`.
pub trait JsonValue: sealed::Sealed {
    #[doc(hidden)]
    const IS_TEXT: bool;
}

/// A structured JSON column for [`Repeater`](crate::Repeater): `serde_json::Value`, `laravel::db::Json<T>`,
/// and their `Option`s. Plain `String` columns are rejected at compile time.
pub trait RepeaterValue: sealed::Sealed {}

/// An integer column holding a 1-based row order (`1..=200`) for [`Table::reorderable`](crate::Table::reorderable):
/// `i16`, `i32`, `i64`, `u16`, `u32`, `u64` (and their `Option`s). `i8` and `u8` are excluded so 1..=200 never overflows.
pub trait OrderValue: sealed::Sealed + IntoExpr + Clone + Send + Sync + 'static {
    #[doc(hidden)]
    fn from_position(position: u16) -> Self;
}

/// A date (`civil::Date`) or a moment in time (`Timestamp`).
pub trait TemporalValue: sealed::Sealed {
    /// How the renderer shows the value.
    const FORMAT: DateFormat;
}

/// A calendar date: `civil::Date`. For `DatePicker`.
pub trait DateValue: TemporalValue {}

/// A moment in time: `Timestamp`. For `DateTimePicker`.
pub trait DateTimeValue: TemporalValue {}

/// A number written in a builder, such as `.min(0)` or `.step(0.5)`: an integer or a finite `f64`.
pub trait NumberLiteral: sealed::Sealed + Copy {
    /// The number as JSON; a whole `f64` becomes an integer (`0.0` → `0`).
    ///
    /// # Panics
    ///
    /// On NaN or infinity, when the panel boots.
    fn to_json(self) -> serde_json::Number;

    /// False for NaN and infinity, which have no JSON form.
    fn is_finite(self) -> bool {
        true
    }
}

/// A decoded form field value per schema v1.2 (`FieldValue`: scalar or list of strings).
#[derive(Clone, Debug, PartialEq)]
pub enum FieldValue {
    Null,
    Bool(bool),
    Number(serde_json::Number),
    String(String),
    Strings(Vec<String>),
}

/// Failure decoding a JSON value as a `FieldValue` or string list.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum StringListError {
    /// Expected a JSON array of strings, got another JSON kind.
    NotAnArray,
    /// Expected a JSON scalar or string array, got a JSON object.
    UnsupportedObject,
    /// An array element at `index` was not a JSON string.
    NonStringElement { index: usize },
    /// Array length exceeded `MAX_ARRAY_ITEMS`.
    TooManyItems { max: usize, actual: usize },
    /// Malformed JSON text in a serialized column.
    InvalidJson(String),
}

impl fmt::Display for StringListError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotAnArray => f.write_str("expected a JSON array of strings"),
            Self::UnsupportedObject => f.write_str("expected a scalar or string array, got a JSON object"),
            Self::NonStringElement { index } => write!(f, "element at index {index} is not a string"),
            Self::TooManyItems { max, actual } => {
                write!(f, "too many items: got {actual}, maximum is {max}")
            }
            Self::InvalidJson(message) => write!(f, "invalid JSON string list: {message}"),
        }
    }
}

impl std::error::Error for StringListError {}

/// Failure checking string-list constraints (`min_items`, `max_items`, `max_tag_length`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum StringListViolation {
    /// Array length exceeded `MAX_ARRAY_ITEMS`.
    HardCapExceeded { max: usize, actual: usize },
    /// Fewer items than `min_items`.
    TooFewItems { min: u16, actual: usize },
    /// More items than `max_items`.
    TooManyItems { max: u16, actual: usize },
    /// Item at `index` exceeded `max_tag_length` Unicode characters.
    TagTooLong { index: usize, max: u32, actual: usize },
}

impl fmt::Display for StringListViolation {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::HardCapExceeded { max, actual } => {
                write!(f, "at most {max} items allowed, got {actual}")
            }
            Self::TooFewItems { min, actual } => {
                write!(f, "at least {min} items required, got {actual}")
            }
            Self::TooManyItems { max, actual } => {
                write!(f, "at most {max} items allowed, got {actual}")
            }
            Self::TagTooLong { index, max, actual } => {
                write!(f, "item {index} is {actual} characters, maximum is {max}")
            }
        }
    }
}

impl std::error::Error for StringListViolation {}

impl FieldValue {
    /// Decodes a schema v1.2 `FieldValue` from JSON, enforcing `MAX_ARRAY_ITEMS` on string arrays.
    pub fn from_json(value: &Value) -> Result<Self, StringListError> {
        match value {
            Value::Null => Ok(Self::Null),
            Value::Bool(flag) => Ok(Self::Bool(*flag)),
            Value::Number(num) => Ok(Self::Number(num.clone())),
            Value::String(text) => Ok(Self::String(text.clone())),
            Value::Array(_) => parse_string_list(value).map(Self::Strings),
            Value::Object(_) => Err(StringListError::UnsupportedObject),
        }
    }

    /// Encodes this field value into JSON.
    #[must_use]
    pub fn to_json(&self) -> Value {
        match self {
            Self::Null => Value::Null,
            Self::Bool(flag) => Value::Bool(*flag),
            Self::Number(num) => Value::Number(num.clone()),
            Self::String(text) => Value::String(text.clone()),
            Self::Strings(items) => serialize_string_list(items),
        }
    }

    /// Returns the items when this value holds a string list.
    #[must_use]
    pub fn as_strings(&self) -> Option<&[String]> {
        match self {
            Self::Strings(items) => Some(items),
            _ => None,
        }
    }
}

/// Parses a JSON array of strings into `Vec<String>`, enforcing `MAX_ARRAY_ITEMS`.
pub fn parse_string_list(value: &Value) -> Result<Vec<String>, StringListError> {
    let Some(items) = value.as_array() else {
        return Err(StringListError::NotAnArray);
    };
    if items.len() > MAX_ARRAY_ITEMS {
        return Err(StringListError::TooManyItems {
            max: MAX_ARRAY_ITEMS,
            actual: items.len(),
        });
    }
    let mut out = Vec::with_capacity(items.len());
    for (index, item) in items.iter().enumerate() {
        let Some(text) = item.as_str() else {
            return Err(StringListError::NonStringElement { index });
        };
        out.push(text.to_owned());
    }
    Ok(out)
}

/// Parses a JSON-encoded text string (such as a SQLite JSON column) into a list of strings.
pub fn parse_string_list_json(raw: &str) -> Result<Vec<String>, StringListError> {
    let value: Value = serde_json::from_str(raw).map_err(|error| StringListError::InvalidJson(error.to_string()))?;
    parse_string_list(&value)
}

/// Converts a slice of strings into a JSON array value.
#[must_use]
pub fn serialize_string_list(items: &[String]) -> Value {
    Value::Array(items.iter().cloned().map(Value::String).collect())
}

/// Serializes a slice of strings into JSON text (`["a","b"]`).
pub fn serialize_string_list_json(items: &[String]) -> Result<String, serde_json::Error> {
    serde_json::to_string(items)
}

/// Validates string-list length bounds and per-item character limits (`min_items`, `max_items`,
/// `max_tag_length`), always enforcing `MAX_ARRAY_ITEMS`.
pub fn validate_string_list(
    items: &[String],
    min_items: Option<u16>,
    max_items: Option<u16>,
    max_tag_length: Option<u32>,
) -> Result<(), StringListViolation> {
    if items.len() > MAX_ARRAY_ITEMS {
        return Err(StringListViolation::HardCapExceeded {
            max: MAX_ARRAY_ITEMS,
            actual: items.len(),
        });
    }
    if let Some(min) = min_items
        && items.len() < usize::from(min)
    {
        return Err(StringListViolation::TooFewItems {
            min,
            actual: items.len(),
        });
    }
    if let Some(max) = max_items
        && items.len() > usize::from(max)
    {
        return Err(StringListViolation::TooManyItems {
            max,
            actual: items.len(),
        });
    }
    if let Some(max_len) = max_tag_length {
        for (index, item) in items.iter().enumerate() {
            let actual = item.chars().count();
            if actual > max_len as usize {
                return Err(StringListViolation::TagTooLong {
                    index,
                    max: max_len,
                    actual,
                });
            }
        }
    }
    Ok(())
}

macro_rules! sealed {
    ($($t:ty),*) => {
        $(
            impl sealed::Sealed for $t {}
            impl sealed::Sealed for Option<$t> {}
        )*
    };
}

macro_rules! kind {
    ($kind:ident: $($t:ty),*) => {
        $(
            impl $kind for $t {}
            impl $kind for Option<$t> {}
        )*
    };
}

macro_rules! temporal {
    ($($t:ty => $format:expr),*) => {
        $(
            impl TemporalValue for $t {
                const FORMAT: DateFormat = $format;
            }
            impl TemporalValue for Option<$t> {
                const FORMAT: DateFormat = $format;
            }
        )*
    };
}

sealed!(
    String,
    bool,
    i8,
    i16,
    i32,
    i64,
    u8,
    u16,
    u32,
    u64,
    f32,
    f64,
    Date,
    Timestamp,
    Vec<String>,
    Value
);
impl<T> sealed::Sealed for Json<T> {}
impl<T> sealed::Sealed for Option<Json<T>> {}
kind!(TextValue: String);
kind!(NumberValue: i8, i16, i32, i64, u8, u16, u32, u64, f32, f64);
kind!(IntegerValue: i8, i16, i32, i64, u8, u16, u32, u64);
kind!(BoolValue: bool);
kind!(StringListValue: Vec<String>, Json<Vec<String>>);
kind!(FileValue: String, Vec<String>, Json<Vec<String>>);
impl JsonValue for Value {
    const IS_TEXT: bool = false;
}
impl JsonValue for Option<Value> {
    const IS_TEXT: bool = false;
}
impl<T> JsonValue for Json<T> {
    const IS_TEXT: bool = false;
}
impl<T> JsonValue for Option<Json<T>> {
    const IS_TEXT: bool = false;
}
impl JsonValue for String {
    const IS_TEXT: bool = true;
}
impl JsonValue for Option<String> {
    const IS_TEXT: bool = true;
}
impl RepeaterValue for Value {}
impl RepeaterValue for Option<Value> {}
impl<T> RepeaterValue for Json<T> {}
impl<T> RepeaterValue for Option<Json<T>> {}

macro_rules! order_int {
    ($($t:ty => $conv:expr),*) => {
        $(
            impl OrderValue for $t {
                fn from_position(position: u16) -> Self {
                    ($conv)(position)
                }
            }
            impl OrderValue for Option<$t> {
                fn from_position(position: u16) -> Self {
                    Some(($conv)(position))
                }
            }
        )*
    };
}

order_int!(
    i16 => |p: u16| i16::try_from(p).expect("reorder position is within 1..=200"),
    i32 => i32::from,
    i64 => i64::from,
    u16 => |p: u16| p,
    u32 => u32::from,
    u64 => u64::from
);
temporal!(Date => DateFormat::Date, Timestamp => DateFormat::Datetime);
kind!(DateValue: Date);
kind!(DateTimeValue: Timestamp);

macro_rules! integer_literal {
    ($($t:ty),*) => {
        $(
            impl NumberLiteral for $t {
                fn to_json(self) -> serde_json::Number {
                    self.into()
                }
            }
        )*
    };
}

integer_literal!(i32, i64, u32, u64);

impl NumberLiteral for f64 {
    fn to_json(self) -> serde_json::Number {
        #[allow(
            clippy::cast_possible_truncation,
            reason = "only whole numbers inside the i64 range are cast"
        )]
        if self.fract() == 0.0 && self.abs() < 9.0e15 {
            return (self as i64).into();
        }
        serde_json::Number::from_f64(self).expect("a number in a Tinoleaf builder must be finite")
    }

    fn is_finite(self) -> bool {
        f64::is_finite(self)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        FieldValue, MAX_ARRAY_ITEMS, NumberLiteral, StringListError, StringListViolation, parse_string_list,
        parse_string_list_json, serialize_string_list, serialize_string_list_json, validate_string_list,
    };

    #[test]
    fn whole_floats_become_integers() {
        assert_eq!(serde_json::json!(0.0_f64.to_json()), serde_json::json!(0));
        assert_eq!(serde_json::json!(99.5_f64.to_json()), serde_json::json!(99.5));
        assert_eq!(serde_json::json!((-3_i64).to_json()), serde_json::json!(-3));
    }

    #[test]
    fn field_value_round_trips_scalars_and_string_lists() {
        for raw in [
            json!(null),
            json!(true),
            json!(390_000),
            json!("Bánh kem"),
            json!(["Ghi chữ", "Nến"]),
        ] {
            let parsed = FieldValue::from_json(&raw).expect("valid field value");
            assert_eq!(parsed.to_json(), raw);
        }
        assert_eq!(
            FieldValue::from_json(&json!({})),
            Err(StringListError::UnsupportedObject)
        );
        assert_eq!(
            FieldValue::from_json(&json!(["ok", 1])),
            Err(StringListError::NonStringElement { index: 1 })
        );
    }

    #[test]
    fn string_list_parse_serialize_and_cap() {
        let items = vec!["Ghi chữ".to_owned(), "Nến".to_owned()];
        let encoded = serialize_string_list_json(&items).unwrap();
        assert_eq!(parse_string_list_json(&encoded).unwrap(), items);
        assert_eq!(parse_string_list(&serialize_string_list(&items)).unwrap(), items);
        assert_eq!(parse_string_list(&json!("not-array")), Err(StringListError::NotAnArray));

        let too_many: Vec<String> = (0..=MAX_ARRAY_ITEMS).map(|i| format!("t{i}")).collect();
        assert_eq!(
            parse_string_list(&serialize_string_list(&too_many)),
            Err(StringListError::TooManyItems {
                max: MAX_ARRAY_ITEMS,
                actual: MAX_ARRAY_ITEMS + 1,
            })
        );
    }

    #[test]
    fn validate_string_list_checks_bounds_and_unicode_tag_length() {
        let items = vec!["Ghi chữ".to_owned(), "Nến".to_owned()];
        assert_eq!(validate_string_list(&items, Some(1), Some(3), Some(10)), Ok(()));
        assert_eq!(
            validate_string_list(&items, Some(3), None, None),
            Err(StringListViolation::TooFewItems { min: 3, actual: 2 })
        );
        assert_eq!(
            validate_string_list(&items, None, Some(1), None),
            Err(StringListViolation::TooManyItems { max: 1, actual: 2 })
        );
        // "Ghi chữ" has 7 Unicode scalar values (more UTF-8 bytes).
        assert_eq!(validate_string_list(&items, None, None, Some(7)), Ok(()));
        assert_eq!(
            validate_string_list(&items, None, None, Some(6)),
            Err(StringListViolation::TagTooLong {
                index: 0,
                max: 6,
                actual: 7,
            })
        );
    }
}
