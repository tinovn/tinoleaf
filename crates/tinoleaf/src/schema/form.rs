use serde::{Deserialize, Serialize};
use serde_json::{Number, Value};

use super::common::{Choice, ChoiceWithDescription, Icon, is_false};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Form {
    /// 1, 2, 3 or 4. `None` = 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub columns: Option<u8>,
    pub sections: Vec<Section>,
    /// Form tabs. Omitted when the form does not use tabs; when present, `sections` is `[]`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tabs: Vec<FormTab>,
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

/// Condition that locks a form field when the target field's JSON value satisfies `op`.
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
    pub hint: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub placeholder: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub span: Option<FieldSpan>,
    /// Initial value on a create form: a string, number, boolean, or list of strings, never null.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default: Option<Value>,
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
    },
    Textarea {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_length: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rows: Option<u8>,
    },
    Select {
        /// Static choices. `None`: the renderer loads them from `GET {path}/_options/{resource}/{name}`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        options: Option<Vec<Choice>>,
        #[serde(default, skip_serializing_if = "is_false")]
        searchable: bool,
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
    },
    /// Value `YYYY-MM-DD`.
    Date,
    /// Value RFC 3339 with offset; shown in the panel time zone.
    Datetime,
    MultiSelect {
        /// Static choices. `None`: the renderer loads them from `GET {path}/_options/{resource}/{name}`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        options: Option<Vec<Choice>>,
        #[serde(default, skip_serializing_if = "is_false")]
        searchable: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        min_items: Option<u16>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_items: Option<u16>,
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
    },
    /// Monospace JSON text input exchanging JSON text strings.
    Json {
        /// Visible text rows (`4..=30`). `None` = 8.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rows: Option<u8>,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TextInputType {
    Text,
    Email,
    Tel,
    Url,
}
