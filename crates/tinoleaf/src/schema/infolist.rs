use serde::{Deserialize, Serialize};

use super::common::{deserialize_const_true, is_false};
use super::table::{BadgeOption, DateFormat, DatePart, TextLink};

/// Read-only view layout of a record view page.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Infolist {
    /// 1, 2 or 3. `None` = 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub columns: Option<u8>,
    pub sections: Vec<InfolistSection>,
    /// Status beside the title, always a `badge` entry (`schema/v1` 1.23).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub badge: Option<Entry>,
    /// Three to five values in a strip under the title (`schema/v1` 1.23); omitted when empty.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub facts: Vec<Entry>,
    /// Leaves out entries without a value, and sections with nothing left (`schema/v1` 1.23); omitted when false.
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub hide_empty: bool,
    /// Relations below the record become tabs of the page when there are two or more, after one for the record itself
    /// (`schema/v1` 1.23); omitted when false.
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub relation_tabs: bool,
}

/// Group of read-only entries on a record view page.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct InfolistSection {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Drawn in the narrow side column.
    #[serde(default, skip_serializing_if = "is_false")]
    pub aside: bool,
    /// 1, 2 or 3. `None` = 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub columns: Option<u8>,
    /// Key of the section in `InfolistRecord._sections` (`schema/v1` 1.23). A section with a name is drawn only when the
    /// record has that key.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Text of the link at the end of the title row, drawn when `_sections` has its address (`schema/v1` 1.23).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
    pub entries: Vec<Entry>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EntrySpan {
    /// The whole row of a multi-column infolist section.
    Full,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Entry {
    pub name: String,
    /// Every entry but `app` has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub span: Option<EntrySpan>,
    #[serde(flatten)]
    pub kind: EntryKind,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum EntryKind {
    Text {
        #[serde(default, skip_serializing_if = "is_false")]
        mono: bool,
        #[serde(default, skip_serializing_if = "is_false")]
        copyable: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        placeholder: Option<String>,
        /// Render the entry as a plain `<a href>` link bypassing the SPA router using `InfolistRecord._urls[name]`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        link: Option<TextLink>,
    },
    Number {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        decimals: Option<u8>,
        /// Unit after the number, such as `món`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        suffix: Option<String>,
    },
    Money {
        /// ISO 4217 code.
        currency: String,
        /// Minor-unit digits: the value is an integer count of 10^-decimals units. `None` = 0, as for VND.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        decimals: Option<u8>,
        /// Show the money amount spelled out in words below the number (`schema/v1` 1.19); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        in_words: bool,
    },
    Badge {
        options: Vec<BadgeOption>,
        /// Show the label as plain text instead of a colored badge (`schema/v1` 1.22); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        plain: bool,
    },
    Boolean {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        true_label: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        false_label: Option<String>,
    },
    Date {
        format: DateFormat,
        /// Show the Vietnamese lunar calendar date (UTC+7) beside the Gregorian date (`schema/v1` 1.19); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        lunar: bool,
        /// Show only this part of a timestamp (`schema/v1` 1.23); the value stays whole.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        part: Option<DatePart>,
    },
    Image {
        #[serde(default, skip_serializing_if = "is_false")]
        multiple: bool,
    },
    /// Displays a read-only formatted JSON string in a monospace block.
    Json {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        placeholder: Option<String>,
    },
    /// A React component of the host application over the whole row; its props are in
    /// `InfolistRecord._props[name]` (`schema/v1` 1.21).
    App { component: String },
}
