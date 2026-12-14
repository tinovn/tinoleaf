use serde::{Deserialize, Serialize};
use serde_json::Number;

use super::common::{Color, Icon};
use super::response::Row;
use super::table::Column;

/// A dashboard widget. Its data comes from `GET {path}/_widgets/{id}`, so one failing widget leaves the
/// others drawn.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Widget {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// `None` = full width.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub span: Option<WidgetSpan>,
    #[serde(flatten)]
    pub kind: WidgetKind,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WidgetSpan {
    Full,
    Main,
    Side,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum WidgetKind {
    /// Data: [`StatsData`].
    Stats,
    /// Data: [`TableWidgetData`].
    Table { resource: String, columns: Vec<Column> },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StatFormat {
    Number,
    Money,
    Percent,
}

/// Short text in a colored chip, such as `+12,1%`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct StatBadge {
    pub label: String,
    pub color: Color,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Stat {
    pub label: String,
    /// Raw number; the renderer formats it for the locale.
    pub value: Number,
    pub format: StatFormat,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub currency: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decimals: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub badge: Option<StatBadge>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<Color>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct StatsData {
    pub stats: Vec<Stat>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TableWidgetData {
    pub data: Vec<Row>,
}
