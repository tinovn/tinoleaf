use serde::{Deserialize, Serialize};
use serde_json::{Number, Value};

use super::common::{Choice, ChoiceWithDescription, is_false};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Form {
    /// 1 or 2. `None` = 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub columns: Option<u8>,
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
    pub fields: Vec<Field>,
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

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FieldSpan {
    /// The whole row of a two-column form.
    Full,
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
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TextInputType {
    Text,
    Email,
    Tel,
    Url,
}
