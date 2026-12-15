use serde::{Deserialize, Serialize};
use serde_json::Number;

use super::common::{Color, Icon, is_false};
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

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ChartVariant {
    Bar,
    GroupedBar,
    Line,
    AreaHero,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ChartValueFormat {
    Number,
    Money,
    Percent,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChartRangeOption {
    pub key: String,
    pub label: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum WidgetKind {
    /// Data: [`StatsData`].
    Stats,
    /// Data: [`TableWidgetData`].
    Table { resource: String, columns: Vec<Column> },
    /// Data: [`ChartWidgetData`].
    Chart {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        subtitle: Option<String>,
        variant: ChartVariant,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        format: Option<ChartValueFormat>,
        /// ISO 4217 code.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        currency: Option<String>,
        #[serde(default, skip_serializing_if = "is_false")]
        y_axis: bool,
        #[serde(default, skip_serializing_if = "is_false")]
        highlight_last: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        every: Option<u8>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        ranges: Vec<ChartRangeOption>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        default_range: Option<String>,
    },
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

/// One named numeric series returned by a `ChartWidget` endpoint.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ChartSeriesData {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<Color>,
    pub values: Vec<Number>,
}

/// Response of `GET {path}/_widgets/{id}?range=<key>` for a `ChartWidget`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ChartWidgetData {
    pub labels: Vec<String>,
    pub series: Vec<ChartSeriesData>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delta: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delta_tone: Option<Color>,
}
