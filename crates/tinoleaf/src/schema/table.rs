use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Number, Value};

use super::action::{BulkAction, CustomAction, RowAction};
use super::common::{Breakpoint, Choice, Color, Icon, deserialize_const_true, is_false};
use super::csv::{CsvExportSpec, CsvImportSpec};

/// Aggregate function declared on a [`ColumnKind::Number`] or [`ColumnKind::Money`] column (`schema/v1` 1.17).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SummaryKind {
    Sum,
    Avg,
    Min,
    Max,
}

/// Computed aggregate values across all filtered records for one numeric or money column (`schema/v1` 1.17).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ColumnSummaryValue {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sum: Option<Number>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub avg: Option<Number>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<Number>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<Number>,
}

impl ColumnSummaryValue {
    /// True when every aggregate slot is `None` (e.g. all matching rows held `NULL` in this column).
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.sum.is_none() && self.avg.is_none() && self.min.is_none() && self.max.is_none()
    }
}

/// Inline cell editor input kind derived from the column and its matching form field.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EditableCellKind {
    Text,
    Number,
    Money,
    Select,
    /// A switch, saved as soon as it is pressed (`schema/v1` 1.22).
    Toggle,
}

/// Inline cell editing specification on a table column, derived from the matching form field.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EditableCellSpec {
    pub kind: EditableCellKind,
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub required: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<Number>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<Number>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub step: Option<Number>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_length: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<Choice>>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Column {
    pub name: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "is_false")]
    pub sortable: bool,
    /// Searched by `?q=`, ignoring accents and case.
    #[serde(default, skip_serializing_if = "is_false")]
    pub searchable: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hide_below: Option<Breakpoint>,
    /// Rows may carry a note for this column in `_notes` (`schema/v1` 1.23); omitted when false.
    #[serde(default, skip_serializing_if = "is_false")]
    pub note: bool,
    /// Rows may carry an icon tile for this column in `_tile`: the first text column only (`schema/v1` 1.23).
    #[serde(default, skip_serializing_if = "is_false")]
    pub tile: bool,
    #[serde(flatten)]
    pub kind: ColumnKind,
}

impl Column {
    /// Inline editing specification when enabled on this column.
    #[must_use]
    pub fn editable(&self) -> Option<&EditableCellSpec> {
        match &self.kind {
            ColumnKind::Text { editable, .. }
            | ColumnKind::Number { editable, .. }
            | ColumnKind::Money { editable, .. }
            | ColumnKind::Badge { editable, .. }
            | ColumnKind::Toggle { editable } => editable.as_ref(),
            ColumnKind::Date { .. } | ColumnKind::Image { .. } => None,
        }
    }

    pub(crate) fn editable_slot_mut(&mut self) -> Option<&mut Option<EditableCellSpec>> {
        match &mut self.kind {
            ColumnKind::Text { editable, .. }
            | ColumnKind::Number { editable, .. }
            | ColumnKind::Money { editable, .. }
            | ColumnKind::Badge { editable, .. }
            | ColumnKind::Toggle { editable } => Some(editable),
            ColumnKind::Date { .. } | ColumnKind::Image { .. } => None,
        }
    }

    /// Declared server-computed summary operations (`sum`, `avg`, `min`, `max`), if any.
    #[must_use]
    pub fn summaries(&self) -> &[SummaryKind] {
        match &self.kind {
            ColumnKind::Number { summaries, .. } | ColumnKind::Money { summaries, .. } => summaries,
            ColumnKind::Text { .. }
            | ColumnKind::Badge { .. }
            | ColumnKind::Toggle { .. }
            | ColumnKind::Date { .. }
            | ColumnKind::Image { .. } => &[],
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ColumnKind {
    Text {
        /// Row field shown as a second line.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        description: Option<String>,
        #[serde(default, skip_serializing_if = "is_false")]
        mono: bool,
        #[serde(default, skip_serializing_if = "is_false")]
        copyable: bool,
        /// Show at most this many characters, then an ellipsis; full text on hover and keyboard focus.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        limit: Option<u16>,
        /// Wrap by words up to this many lines, 2 to 4; one line without it (`schema/v1` 1.23).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        lines: Option<u8>,
        /// At least this many pixels wide, 80 to 600 (`schema/v1` 1.24).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        min_width: Option<u16>,
        /// Render the cell as a plain `<a href>` link bypassing the SPA router using `Row._urls[name]`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        link: Option<TextLink>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        editable: Option<EditableCellSpec>,
        /// Server masks sensitive characters before emitting `Row` values (`schema/v1` 1.19); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        masked: bool,
        /// The value is a month as `YYYY-MM`, shown as `11/2026` (`schema/v1` 1.23); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        month: bool,
    },
    Number {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        decimals: Option<u8>,
        /// Unit after the number, such as `cái`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        suffix: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        editable: Option<EditableCellSpec>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        summaries: Vec<SummaryKind>,
    },
    Money {
        /// ISO 4217 code.
        currency: String,
        /// Minor-unit digits: the value is an integer count of 10^-decimals units. `None` = 0, as for VND.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        decimals: Option<u8>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        editable: Option<EditableCellSpec>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        summaries: Vec<SummaryKind>,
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
        #[serde(default, skip_serializing_if = "Option::is_none")]
        editable: Option<EditableCellSpec>,
        /// Show the label as plain text instead of a colored badge (`schema/v1` 1.22); omitted when false.
        #[serde(
            default,
            deserialize_with = "deserialize_const_true",
            skip_serializing_if = "is_false"
        )]
        plain: bool,
    },
    /// Shows a boolean as a switch, which the user can press on the rows that `editable` allows.
    Toggle {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        editable: Option<EditableCellSpec>,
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
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rounded: Option<ImageRounded>,
    },
}

/// Corner radius of an [`ColumnKind::Image`] thumbnail.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ImageRounded {
    Md,
    Full,
}

/// How a [`ColumnKind::Text`] cell or [`super::infolist::EntryKind::Text`] entry links to its `_urls` target.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TextLink {
    Page,
    Download,
    /// A page of another site, in a new tab (`schema/v1` 1.23).
    External,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BadgeOption {
    pub value: String,
    pub label: String,
    pub color: Color,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DateFormat {
    Date,
    Datetime,
}

/// The part of a timestamp that a date column or entry shows (`schema/v1` 1.23).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DatePart {
    Date,
    Time,
}

/// Sent as `filter[name]=<value>`; a ternary filter sends `true` or `false`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Filter {
    pub name: String,
    pub label: String,
    #[serde(flatten)]
    pub kind: FilterKind,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum FilterKind {
    Select {
        /// Static choices. `None`: the renderer loads them from `GET {path}/_options/{resource}/{name}`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        options: Option<Vec<Choice>>,
        #[serde(default, skip_serializing_if = "is_false")]
        searchable: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        display: Option<FilterDisplay>,
        /// Applied when the page URL has no `filter[name]`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        default: Option<String>,
    },
    Ternary {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        true_label: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        false_label: Option<String>,
        /// Applied when the page URL has no `filter[name]`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        default: Option<bool>,
    },
    DateRange {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        default_from: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        default_to: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        min_date: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_date: Option<String>,
        #[serde(default, skip_serializing_if = "is_false")]
        presets: bool,
    },
    /// One month as `YYYY-MM` (`schema/v1` 1.23).
    Month,
}

impl FilterKind {
    /// What the filter holds when a table opens, as `filter[name]` sends it.
    pub(crate) fn default_value(&self) -> Option<String> {
        match self {
            Self::Select { default, .. } => default.clone().filter(|value| !value.is_empty()),
            Self::Ternary { default, .. } => default.map(|value| value.to_string()),
            Self::DateRange {
                default_from,
                default_to,
                ..
            } if default_from.is_some() || default_to.is_some() => Some(format!(
                "{}..{}",
                default_from.as_deref().unwrap_or_default(),
                default_to.as_deref().unwrap_or_default()
            )),
            Self::DateRange { .. } | Self::Month => None,
        }
    }
}

/// Kind of a field declared in [`Table::advanced_filters`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FilterFieldKind {
    Text,
    Number,
    Money,
    Date,
    Select,
    Boolean,
}

/// Operator of a [`FilterRule`] inside [`FilterQuery`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FilterRuleOp {
    Eq,
    Neq,
    Contains,
    Gt,
    Gte,
    Lt,
    Lte,
    Between,
    IsEmpty,
    IsNotEmpty,
    /// Date fields: today in the panel's timezone (`schema/v1` 1.22).
    Today,
    /// Date fields: before today (`schema/v1` 1.22).
    Past,
    /// Date fields: today or later (`schema/v1` 1.22).
    Upcoming,
    /// Date fields: from today to `value` days later (`schema/v1` 1.22).
    NextDays,
}

/// One field offered by a table's sentence-based advanced filter builder.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct FilterFieldSpec {
    pub name: String,
    pub label: String,
    pub kind: FilterFieldKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub currency: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<Choice>>,
}

fn deserialize_optional_scalar<'de, D>(deserializer: D) -> Result<Option<Value>, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Value::deserialize(deserializer)?;
    match &value {
        Value::Null | Value::Bool(_) | Value::Number(_) | Value::String(_) => Ok(Some(value)),
        _ => Err(serde::de::Error::custom(
            "expected scalar (string, number, boolean, or null)",
        )),
    }
}

/// One atomic condition inside [`FilterQuery`].
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FilterRule {
    pub field: String,
    pub op: FilterRuleOp,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_optional_scalar"
    )]
    pub value: Option<Value>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_optional_scalar"
    )]
    pub value_to: Option<Value>,
}

/// How [`FilterQuery`] combines its rules: all (`AND`) or any (`OR`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FilterMatch {
    All,
    Any,
}

/// Sentence-based advanced filter query sent as `?rules=<JSON>` (`1..=10` rules).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FilterQuery {
    #[serde(rename = "match")]
    pub match_mode: FilterMatch,
    pub rules: Vec<FilterRule>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FilterDisplay {
    Dropdown,
    Chips,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SortDirection {
    Asc,
    Desc,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Sort {
    pub column: String,
    pub direction: SortDirection,
}

/// Primary link button shown below the empty-state description when a table is genuinely empty.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct EmptyStateAction {
    pub label: String,
    pub url: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct EmptyState {
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub action: Option<EmptyStateAction>,
}

/// Row density of a customizable table (`schema/v1` 1.15).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TableDensity {
    #[default]
    Default,
    Compact,
}

/// Customization capabilities emitted on `Table.customizable` (`schema/v1` 1.15).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct TableCustomizableSpec {
    /// True when the panel persists preferences on the server via `/_table-preferences/{table_key}`.
    #[serde(default, skip_serializing_if = "is_false")]
    pub persisted: bool,
    /// Columns that cannot be hidden.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub locked_columns: Vec<String>,
    /// Declared columns hidden by default until the user turns them on.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub default_hidden_columns: Vec<String>,
    /// Default row density before the user saves a preference.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_density: Option<TableDensity>,
}

/// User-saved column order, hidden columns, and row density for one customizable table (`schema/v1` 1.15).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct TablePreferencePayload {
    pub column_order: Vec<String>,
    pub hidden_columns: Vec<String>,
    pub density: TableDensity,
}

/// One developer-defined preset tab in a table's shortcuts bar (`schema/v1` 1.16).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TableTabSpec {
    pub slug: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    #[serde(
        default,
        skip_serializing_if = "is_false",
        deserialize_with = "deserialize_const_true"
    )]
    pub badge: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub badge_color: Option<Color>,
    #[serde(
        default,
        skip_serializing_if = "is_false",
        deserialize_with = "deserialize_const_true"
    )]
    pub is_all: bool,
    /// Order of the rows while the tab is open and the user has not sorted, instead of `Table.default_sort`
    /// (`schema/v1` 1.22).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_sort: Option<Sort>,
}

/// Capability flags for user-saved shortcuts on `Table.saved_views` (`schema/v1` 1.16).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SavedViewsCapability {
    pub can_share: bool,
}

/// Captured list state stored in a personal or team-shared shortcut (`schema/v1` 1.16).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SavedViewState {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tab: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub q: Option<String>,
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub filters: std::collections::BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rules: Option<FilterQuery>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sort: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dir: Option<SortDirection>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub column_order: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hidden_columns: Vec<String>,
}

/// One personal or team-shared shortcut returned by `/_views/{resource}` (`schema/v1` 1.16).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SavedViewItem {
    pub id: String,
    pub name: String,
    pub is_shared: bool,
    pub can_manage: bool,
    pub state: SavedViewState,
}

/// Response of `GET {path}/_views/{resource}` (`schema/v1` 1.16).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SavedViewsListResponse {
    pub items: Vec<SavedViewItem>,
}

/// Response of `GET {path}/_tab-counts/{resource}` (`schema/v1` 1.16).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TabCountsResponse {
    pub counts: std::collections::BTreeMap<String, u64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Table {
    pub columns: Vec<Column>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub filters: Vec<Filter>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub actions: Vec<RowAction>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub bulk_actions: Vec<BulkAction>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub header_actions: Vec<CustomAction>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_sort: Option<Sort>,
    /// Default page size: 10, 25, 50 or 100. `None` = 25.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub per_page: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub empty_state: Option<EmptyState>,
    /// Whether the resource supports soft deletes (`deleted_at`).
    #[serde(default, skip_serializing_if = "is_false")]
    pub soft_deletes: bool,
    /// CSV export configuration when the user may export.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub csv_export: Option<CsvExportSpec>,
    /// CSV import configuration when the user may import and create.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub csv_import: Option<CsvImportSpec>,
    /// Rows can be dragged into a new order and saved with `POST _reorder`.
    #[serde(default, skip_serializing_if = "is_false")]
    pub reorderable: bool,
    /// Fields available to the sentence-based advanced filter builder (`?rules=`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub advanced_filters: Vec<FilterFieldSpec>,
    /// Column visibility, column ordering, and row density customization configuration.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub customizable: Option<TableCustomizableSpec>,
    /// Developer-defined preset tabs rendered in the shortcuts bar (`?tab=<slug>`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tabs: Vec<TableTabSpec>,
    /// Default preset tab slug when `?tab=` is omitted.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_tab: Option<String>,
    /// User-saved shortcut capabilities when both the panel and table enable `saved_views`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub saved_views: Option<SavedViewsCapability>,
    /// Enable the quick-view drawer on the resource list page (`schema/v1` 1.20); omitted when false.
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub quick_view: bool,
    /// The server searches the table its own way: show the search box although no column is `searchable`
    /// (`schema/v1` 1.22); omitted when false.
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub searchable: bool,
    /// Text shown in the empty search box (`schema/v1` 1.22); `None` lists the searchable columns.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub search_placeholder: Option<String>,
}
