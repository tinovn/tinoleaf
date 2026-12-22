use serde::{Deserialize, Serialize};
use serde_json::{Map, Number, Value};

use super::common::{Choice, ChoiceWithDescription, Icon, deserialize_const_true, is_false};

/// One item of a repeater field value: sub-field names (plus optional server-owned `item_key` and
/// `lock_field`) mapped to scalar, string-list, or nested repeater-item-list JSON values.
pub type RepeaterItem = Map<String, Value>;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Form {
    /// 1, 2, 3 or 4. `None` = 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub columns: Option<u8>,
    pub sections: Vec<Section>,
    /// Form tabs. Omitted when the form does not use tabs; when present, `sections` is `[]`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tabs: Vec<FormTab>,
    /// Offer the "Save and add another" secondary submit action on a create page (`schema/v1` 1.20); omitted when false.
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub create_another: bool,
    /// Disable the unsaved-changes leave confirmation on this form (`schema/v1` 1.20); omitted when active.
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub no_unsaved_warning: bool,
    /// Disable the floating SaveBar when the footer SaveBar scrolls out of view on a dirty form (`schema/v1` 1.20); omitted when active.
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub no_floating_save_bar: bool,
}

/// One tab of a multi-tab form.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FormTab {
    pub id: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    pub sections: Vec<Section>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Section {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Drawn in the narrow side column.
    #[serde(default, skip_serializing_if = "is_false")]
    pub aside: bool,
    /// 1, 2, 3 or 4. `None` = inherit `Form.columns`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub columns: Option<u8>,
    pub fields: Vec<Field>,
    /// Mixed fields and fieldsets in declaration order. Omitted when the section has no fieldsets;
    /// when present, `fields` is `[]`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub items: Vec<SectionItem>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct FieldsetWire {
    title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    columns: Option<u8>,
    fields: Vec<Field>,
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum FieldsetRef<'a> {
    Fieldset {
        title: &'a str,
        #[serde(skip_serializing_if = "Option::is_none")]
        columns: Option<u8>,
        fields: &'a [Field],
    },
}

/// Lightweight titled group of fields inside a form section.
#[derive(Clone, Debug, PartialEq)]
pub struct Fieldset {
    pub title: String,
    /// 1, 2, 3 or 4. `None` = inherit the section or form columns.
    pub columns: Option<u8>,
    pub fields: Vec<Field>,
}

impl From<FieldsetWire> for Fieldset {
    fn from(wire: FieldsetWire) -> Self {
        Self {
            title: wire.title,
            columns: wire.columns,
            fields: wire.fields,
        }
    }
}

impl Serialize for Fieldset {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        FieldsetRef::Fieldset {
            title: &self.title,
            columns: self.columns,
            fields: &self.fields,
        }
        .serialize(serializer)
    }
}

impl<'de> Deserialize<'de> for Fieldset {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(tag = "type", rename_all = "snake_case")]
        enum Wire {
            Fieldset(FieldsetWire),
        }
        let Wire::Fieldset(wire) = Wire::deserialize(deserializer)?;
        Ok(wire.into())
    }
}

/// One item in `Section.items`: either a form field or a [`Fieldset`].
// Keeping `Field` unboxed preserves the public v0.2 `SectionItem::Field(Field)` variant signature.
#[allow(clippy::large_enum_variant)]
#[derive(Clone, Debug, PartialEq)]
pub enum SectionItem {
    Field(Field),
    Fieldset(Fieldset),
}

impl Serialize for SectionItem {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::Field(field) => field.serialize(serializer),
            Self::Fieldset(fieldset) => fieldset.serialize(serializer),
        }
    }
}

impl<'de> Deserialize<'de> for SectionItem {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(deserializer)?;
        let Some(tag) = value.get("type").and_then(Value::as_str) else {
            return Err(serde::de::Error::missing_field("type"));
        };
        if tag == "fieldset" {
            serde_json::from_value::<Fieldset>(value)
                .map(Self::Fieldset)
                .map_err(serde::de::Error::custom)
        } else {
            serde_json::from_value::<Field>(value)
                .map(Self::Field)
                .map_err(serde::de::Error::custom)
        }
    }
}

/// Operator of a [`FieldCondition`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConditionOp {
    Eq,
    Neq,
    In,
    NotIn,
    Filled,
    Blank,
}

/// Non-null scalar value compared by a [`FieldCondition`]: a JSON string, number, or boolean.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ConditionValue {
    String(String),
    Number(Number),
    Bool(bool),
}

/// Condition that locks (`disabled_when`) or shows (`visible_when`) a form field when the target
/// field's JSON value satisfies `op`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FieldCondition {
    pub field: String,
    pub op: ConditionOp,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<ConditionValue>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub values: Vec<ConditionValue>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Field {
    pub name: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "is_false")]
    pub required: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub disabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub disabled_when: Option<Box<FieldCondition>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub visible_when: Option<Box<FieldCondition>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hint: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub placeholder: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub span: Option<FieldSpan>,
    /// Initial value on a create form: a string, number, boolean, list of strings, or list of
    /// repeater items, never null.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default: Option<Value>,
    /// Retain the current value when resetting the create form after "Save and add another" (`schema/v1` 1.20); omitted when false.
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub keep_on_create_another: bool,
    #[serde(flatten)]
    pub kind: FieldKind,
}

/// How many columns a form field occupies in a multi-column form (`"full"` or `1..=4`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FieldSpan {
    /// The whole row of a multi-column form.
    Full,
    /// Span an explicit number of grid columns (`1..=4`).
    Columns(u8),
}

impl Serialize for FieldSpan {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::Full => serializer.serialize_str("full"),
            Self::Columns(cols) => serializer.serialize_u8(*cols),
        }
    }
}

impl<'de> Deserialize<'de> for FieldSpan {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct FieldSpanVisitor;

        impl serde::de::Visitor<'_> for FieldSpanVisitor {
            type Value = FieldSpan;

            fn expecting(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                formatter.write_str("\"full\" or an integer from 1 to 4")
            }

            fn visit_str<E: serde::de::Error>(self, value: &str) -> Result<Self::Value, E> {
                if value == "full" {
                    Ok(FieldSpan::Full)
                } else {
                    Err(E::invalid_value(serde::de::Unexpected::Str(value), &self))
                }
            }

            fn visit_u64<E: serde::de::Error>(self, value: u64) -> Result<Self::Value, E> {
                match u8::try_from(value) {
                    Ok(cols @ 1..=4) => Ok(FieldSpan::Columns(cols)),
                    _ => Err(E::invalid_value(serde::de::Unexpected::Unsigned(value), &self)),
                }
            }

            fn visit_i64<E: serde::de::Error>(self, value: i64) -> Result<Self::Value, E> {
                match u8::try_from(value) {
                    Ok(cols @ 1..=4) => Ok(FieldSpan::Columns(cols)),
                    _ => Err(E::invalid_value(serde::de::Unexpected::Signed(value), &self)),
                }
            }
        }

        deserializer.deserialize_any(FieldSpanVisitor)
    }
}

/// Repeater-specific schema configuration carried by [`FieldKind::Repeater`].
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RepeaterField {
    pub fields: Vec<Field>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub add_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub item_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub item_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lock_field: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub reorderable: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub collapsible: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub cloneable: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_items: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_items: Option<u16>,
    /// Grid columns for sub-fields inside each item (`1..=4`). `None` = 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub columns: Option<u8>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum FieldKind {
    Text {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        input: Option<TextInputType>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_length: Option<u32>,
        #[serde(default, skip_serializing_if = "is_false")]
        mono: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        suffix: Option<String>,
        /// Vietnamese identifier format validated and normalized on the server (`schema/v1` 1.19).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        vn_format: Option<VnTextFormat>,
        /// Normalize validated Vietnamese phone numbers to `+84...` E.164 format (`schema/v1` 1.19); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        phone_e164: bool,
        /// Hide the live `{count} / {max_length}` counter when `max_length` is set (`schema/v1` 1.20); omitted when shown.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        no_character_count: bool,
    },
    Textarea {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_length: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rows: Option<u8>,
        /// Hide the live `{count} / {max_length}` counter when `max_length` is set (`schema/v1` 1.20); omitted when shown.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        no_character_count: bool,
    },
    Select {
        /// Static choices. `None`: the renderer loads them from `GET {path}/_options/{resource}/{name}`
        /// (or `POST {path}/_options/{resource}/{field_path}` when `options_from_server` is `true`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        options: Option<Vec<Choice>>,
        #[serde(default, skip_serializing_if = "is_false")]
        searchable: bool,
        /// Choices are computed dynamically on the server via `POST _options` and re-validated on save.
        #[serde(default, skip_serializing_if = "is_false")]
        options_from_server: bool,
        /// Sibling fields in the same scope whose changes trigger a re-fetch of server options.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        depends_on: Vec<String>,
    },
    Toggle,
    Number {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        min: Option<Number>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max: Option<Number>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        step: Option<Number>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        suffix: Option<String>,
    },
    Money {
        /// ISO 4217 code.
        currency: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        decimals: Option<u8>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        min: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max: Option<i64>,
        /// Show live money amount in words below the input (`schema/v1` 1.19); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        in_words: bool,
    },
    /// Value `YYYY-MM-DD`.
    Date {
        /// Show Vietnamese lunar dates (UTC+7) in the calendar picker and below the input (`schema/v1` 1.19); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        lunar: bool,
    },
    /// Value RFC 3339 with offset; shown in the panel time zone.
    Datetime {
        /// Show Vietnamese lunar dates (UTC+7) in the calendar picker and below the input (`schema/v1` 1.19); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        lunar: bool,
    },
    MultiSelect {
        /// Static choices. `None`: the renderer loads them from `GET {path}/_options/{resource}/{name}`
        /// (or `POST {path}/_options/{resource}/{field_path}` when `options_from_server` is `true`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        options: Option<Vec<Choice>>,
        #[serde(default, skip_serializing_if = "is_false")]
        searchable: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        min_items: Option<u16>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_items: Option<u16>,
        /// Choices are computed dynamically on the server via `POST _options` and re-validated on save.
        #[serde(default, skip_serializing_if = "is_false")]
        options_from_server: bool,
        /// Sibling fields in the same scope whose changes trigger a re-fetch of server options.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        depends_on: Vec<String>,
    },
    CheckboxList {
        options: Vec<ChoiceWithDescription>,
        /// 1, 2 or 3. `None` = 1.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        columns: Option<u8>,
        #[serde(default, skip_serializing_if = "is_false")]
        bulk_toggleable: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        min_items: Option<u16>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_items: Option<u16>,
    },
    Radio {
        options: Vec<ChoiceWithDescription>,
        #[serde(default, skip_serializing_if = "is_false")]
        cards: bool,
        /// Draw choices as `ChoiceButtons` with optional icon and color (`schema/v1` 1.20); mutually exclusive with `cards`.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        buttons: bool,
    },
    Tags {
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        suggestions: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_items: Option<u16>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_tag_length: Option<u32>,
    },
    FileUpload {
        #[serde(default, skip_serializing_if = "is_false")]
        image: bool,
        #[serde(default, skip_serializing_if = "is_false")]
        multiple: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_files: Option<u8>,
        max_kb: u32,
        accept: Vec<String>,
        /// Hide the automatic file count, format, and size summary below the dropzone (`schema/v1` 1.20); omitted when shown.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        no_constraints_hint: bool,
    },
    /// Monospace JSON text input exchanging JSON text strings.
    Json {
        /// Visible text rows (`4..=30`). `None` = 8.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rows: Option<u8>,
    },
    /// Repeatable list of structured sub-field items (up to 2 nesting levels; max 200 items by default).
    Repeater(Box<RepeaterField>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TextInputType {
    Text,
    Email,
    Tel,
    Url,
}

/// Vietnamese business or personal identifier format validated and normalized on the server (`schema/v1` 1.19).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VnTextFormat {
    TaxCode,
    EnterpriseTaxCode,
    Cccd,
    Phone,
    PhoneWithLandline,
}
