use serde::{Deserialize, Serialize};
use serde_json::Number;

use super::common::{Color, Icon, deserialize_const_true, is_false};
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
    Donut,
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
        /// Enable the Chart | Table toggle in the widget header (`schema/v1` 1.19); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        table_view: bool,
        /// Enable the client-side CSV download button in the widget header (`schema/v1` 1.19); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        csv_download: bool,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub previous_value: Option<String>,
    /// Optional trend points drawn as a compact sparkline inside the KPI tile (`schema/v1` 1.19).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sparkline: Vec<Number>,
}

/// Built-in dashboard period preset identifier (`schema/v1` 1.14).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum PeriodPresetKind {
    #[serde(rename = "today")]
    Today,
    #[serde(rename = "7d")]
    Days7,
    #[serde(rename = "30d")]
    Days30,
    #[serde(rename = "quarter")]
    Quarter,
    #[serde(rename = "year")]
    Year,
}

impl PeriodPresetKind {
    /// Wire string representation matching `PeriodPresetKind` in JSON Schema.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Today => "today",
            Self::Days7 => "7d",
            Self::Days30 => "30d",
            Self::Quarter => "quarter",
            Self::Year => "year",
        }
    }

    /// Parses a wire preset string; returns `None` for any unknown value.
    #[must_use]
    pub fn from_str_value(value: &str) -> Option<Self> {
        match value {
            "today" => Some(Self::Today),
            "7d" => Some(Self::Days7),
            "30d" => Some(Self::Days30),
            "quarter" => Some(Self::Quarter),
            "year" => Some(Self::Year),
            _ => None,
        }
    }
}

/// One selectable period preset on the dashboard header.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PeriodPreset {
    pub value: PeriodPresetKind,
    pub label: String,
}

/// Page-level period picker configuration emitted on `Page.period` for a dashboard page.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct DashboardPeriodSpec {
    pub presets: Vec<PeriodPreset>,
    pub default_period: PeriodPresetKind,
    #[serde(default, skip_serializing_if = "is_false")]
    pub allow_custom: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub allow_compare: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub default_compare: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_days: Option<u16>,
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

fn deserialize_chart_widgets<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Vec<Widget>, D::Error> {
    let widgets = Vec::<Widget>::deserialize(deserializer)?;
    for widget in &widgets {
        if !matches!(widget.kind, WidgetKind::Chart { .. }) {
            return Err(serde::de::Error::custom(
                "ListKpisSpec.charts must contain only ChartWidget entries",
            ));
        }
    }
    Ok(widgets)
}

/// Static definition of one KPI tile in `Page.list_kpis` (`schema/v1` 1.20).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListKpiSpec {
    pub id: String,
    pub label: String,
    pub format: StatFormat,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub currency: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decimals: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<Color>,
    /// Slug of a declared `TableTab` on `Table.tabs` activated when clicking this tile.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter_tab: Option<String>,
}

/// Fixed business KPI strip and optional collapsed detail charts on `Page.list_kpis` (`schema/v1` 1.20).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListKpisSpec {
    pub items: Vec<ListKpiSpec>,
    /// Detail `ChartWidget`s rendered inside a closed-by-default collapsible panel; omitted when empty.
    #[serde(
        default,
        deserialize_with = "deserialize_chart_widgets",
        skip_serializing_if = "Vec::is_empty"
    )]
    pub charts: Vec<Widget>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub charts_label: Option<String>,
}

/// Computed value or isolated failure state for one tile in [`ListKpisData`] (`schema/v1` 1.20).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListKpiItemData {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<Number>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub error: bool,
}

/// `200` JSON body of `GET {path}/_list-kpis/{resource}` (`schema/v1` 1.20).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListKpisData {
    pub items: Vec<ListKpiItemData>,
}
