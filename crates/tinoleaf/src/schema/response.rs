use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::action::CustomAction;
use super::common::{Choice, Color, Hue, Icon, is_false};

/// What the current user may do with one record.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct RowCan {
    #[serde(default, skip_serializing_if = "is_false")]
    pub view: bool,
    pub update: bool,
    pub delete: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub restore: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub force_delete: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub trashed: bool,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub actions: BTreeMap<String, bool>,
    /// Columns the current user may edit inline on this row; omitted when none are editable.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub editable_columns: Vec<String>,
}

/// Short text under a cell, computed for the record (`schema/v1` 1.23): "3 days left".
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CellNote {
    pub text: String,
    /// `None` = the muted color of a second line.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<Color>,
}

impl CellNote {
    pub fn new(text: impl Into<String>) -> Self {
        Self {
            text: text.into(),
            color: None,
        }
    }

    /// For a deadline that is near ([`Color::Warning`]) or past ([`Color::Danger`]).
    #[must_use]
    pub fn color(mut self, color: Color) -> Self {
        self.color = Some(color);
        self
    }
}

/// Icon tile before the first cell of a row (`schema/v1` 1.23).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RowTile {
    pub icon: Icon,
    pub hue: Hue,
}

/// One record of a list: `_key`, `_can`, optional `media` URLs, optional `_urls` links, optional `_action_urls` for row link actions, and the declared columns only.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Row {
    #[serde(rename = "_key")]
    pub key: String,
    #[serde(rename = "_can")]
    pub can: RowCan,
    /// Same-origin thumbnail URLs for `ImageColumn` cells (column name → relative URL).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub media: BTreeMap<String, String>,
    /// Same-origin relative URLs for `TextColumn` cells with `link` (column name → safe relative URL).
    #[serde(rename = "_urls", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub urls: BTreeMap<String, String>,
    /// Same-origin relative URLs for row link actions the current user may follow (action slug → safe relative URL).
    #[serde(rename = "_action_urls", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub action_urls: BTreeMap<String, String>,
    /// Colored second lines (column name → note), for the columns with `note` (`schema/v1` 1.23).
    #[serde(rename = "_notes", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub notes: BTreeMap<String, CellNote>,
    /// The record's name, when its first cell does not say it (`schema/v1` 1.23).
    #[serde(rename = "_title", default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// Icon tile of the column with `tile` (`schema/v1` 1.23).
    #[serde(rename = "_tile", default, skip_serializing_if = "Option::is_none")]
    pub tile: Option<RowTile>,
    /// Opaque record version token emitted when optimistic concurrency checking is enabled (`schema/v1` 1.19).
    #[serde(rename = "_version", default, skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    /// Column name → string, number, boolean, or null when the stored value is null.
    #[serde(flatten)]
    pub values: Map<String, Value>,
}

/// Response of `GET {path}/_rows/{resource}`: the paginator JSON of the framework.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Rows {
    pub current_page: u64,
    pub data: Vec<Row>,
    pub from: Option<u64>,
    pub to: Option<u64>,
    pub last_page: u64,
    pub per_page: u64,
    pub total: u64,
    /// Server-computed aggregates across all filtered records (before pagination) for declared summary columns (`schema/v1` 1.17).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub summaries: BTreeMap<String, super::table::ColumnSummaryValue>,
    /// The framework's other keys (`path`, `*_page_url`, `links`), passed through; the renderer does not
    /// need them.
    #[serde(flatten)]
    pub paginator: Map<String, Value>,
}

/// Metadata and same-origin URL of a stored or staged file.
///
/// Also returned as the `200` body of `POST {path}/_uploads/{resource}/{field}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct FileItem {
    pub value: String,
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mime: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
}

/// Response of `GET {path}/_records/{resource}/{key}`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Record {
    pub key: String,
    /// Values of the form fields (scalar, list of strings, or list of repeater items).
    pub data: Map<String, Value>,
    /// Label of the current value of select fields without static choices.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub labels: BTreeMap<String, String>,
    /// Labels of current values of multi_select fields without static choices.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub multi_labels: BTreeMap<String, BTreeMap<String, String>>,
    /// Same-origin preview metadata for `file_upload` fields (field → file items).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub files: BTreeMap<String, Vec<FileItem>>,
    pub can: RowCan,
    /// Opaque record version token emitted when optimistic concurrency checking is enabled (`schema/v1` 1.19).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

/// Response of `GET {path}/_infolist/{resource}/{key}`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct InfolistRecord {
    pub key: String,
    /// Values of the declared infolist entries.
    pub data: Map<String, Value>,
    /// Same-origin relative URLs for `TextEntry` entries with `link` (entry name → safe relative URL).
    #[serde(rename = "_urls", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub urls: BTreeMap<String, String>,
    pub can: RowCan,
    /// Opaque record version token emitted when optimistic concurrency checking is enabled (`schema/v1` 1.19).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    /// Record display title resolved when `quick_view` is enabled (`schema/v1` 1.20).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// Authorized record-level header actions emitted when `quick_view` is enabled (`schema/v1` 1.20); omitted when empty.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub actions: Vec<CustomAction>,
    /// Props of the `app` entries for this record and user, by entry name (`schema/v1` 1.21); omitted when empty.
    #[serde(rename = "_props", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub props: BTreeMap<String, Map<String, Value>>,
    /// Props of `Page.app_sections` for this record and user, by section name (`schema/v1` 1.23); a section without
    /// props here is not drawn. Omitted when empty.
    #[serde(rename = "_app_sections", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub app_sections: BTreeMap<String, Map<String, Value>>,
    /// Icon tile before the title (`schema/v1` 1.23).
    #[serde(rename = "_tile", default, skip_serializing_if = "Option::is_none")]
    pub tile: Option<RowTile>,
    /// Line under the title (`schema/v1` 1.23).
    #[serde(rename = "_subtitle", default, skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    /// Colored notes of `Infolist.facts`, by entry name (`schema/v1` 1.23); omitted when empty.
    #[serde(rename = "_notes", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub notes: BTreeMap<String, CellNote>,
    /// Colors of entry values, by entry name (`schema/v1` 1.23); omitted when empty.
    #[serde(rename = "_colors", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub colors: BTreeMap<String, Color>,
    /// What sections with a name show besides their entries (`schema/v1` 1.23). A section whose record does not exist or
    /// may not be viewed is absent, and so are its entries in `data`.
    #[serde(rename = "_sections", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub sections: BTreeMap<String, SectionHead>,
}

/// What a section of an infolist shows besides its entries (`schema/v1` 1.23).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SectionHead {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lead: Option<SectionLead>,
    /// Address of `InfolistSection.link`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

/// The record a section is about: drawn with its initials (`schema/v1` 1.23).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SectionLead {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sub: Option<String>,
}

/// Response of `POST` (201) and `PATCH` (200) on `_records`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Saved {
    pub key: String,
}

/// Response of `GET {path}/_options/{resource}/{field}` (at most 50 choices) and
/// `POST {path}/_options/{resource}/{field_path}` (at most 200 choices).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Options {
    pub data: Vec<Choice>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NotificationStatus {
    Success,
    Warning,
    Danger,
    Info,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Notification {
    pub status: NotificationStatus,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ActionResult {
    pub notification: Notification,
    /// Page id inside the panel to open next.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub redirect: Option<String>,
    /// Unsaved field values for the record edit form (single-record resource actions only).
    #[serde(default, skip_serializing_if = "Map::is_empty")]
    pub fill_form: Map<String, Value>,
}

/// Response of `GET {path}/_me`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Me {
    pub id: String,
    pub name: String,
    pub email: String,
    /// Role label shown in the account menu, such as "Chủ cửa hàng".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub roles: Option<String>,
}

/// Body of 401, 403, 404, 429 and 500 (`Error` in the JSON Schema).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ErrorBody {
    pub message: String,
}

/// Body of 422: field name (dotted when nested) → messages.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ValidationError {
    pub message: String,
    pub errors: BTreeMap<String, Vec<String>>,
}

/// Body of HTTP `409 Conflict` when an optimistic concurrency check fails (`schema/v1` 1.19).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RecordConflictError {
    pub message: String,
    pub current_version: String,
    #[serde(default, skip_serializing_if = "Map::is_empty")]
    pub current_data: Map<String, Value>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub current_labels: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub current_multi_labels: BTreeMap<String, BTreeMap<String, String>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub changed_fields: Vec<String>,
}

/// Body of `POST {path}/_login`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
    #[serde(default, skip_serializing_if = "is_false")]
    pub remember: bool,
}

/// Body of `POST {path}/_forgot-password`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ForgotPasswordRequest {
    pub email: String,
}

/// Body of `POST {path}/_reset-password`: the email and token of the reset link, and the new password twice.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResetPasswordRequest {
    pub email: String,
    pub token: String,
    pub password: String,
    pub password_confirmation: String,
}

/// Body of `POST {path}/_action/{resource}/bulk_delete`: 1 to 100 keys.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct BulkActionRequest {
    pub ids: Vec<String>,
}

/// Body of `POST {path}/_records/{resource}/_reorder` and
/// `POST {path}/_relations/{resource}/{key}/{relation}/_reorder`: 1 to 200 unique record keys.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReorderRequest {
    pub keys: Vec<String>,
}

/// Body of `POST {path}/_action/{resource}/{action}` for custom and bulk actions.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct ActionRequest {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ids: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub data: Option<RecordInput>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expected_version: Option<String>,
}

/// Body of `POST {path}/_options/{resource}/{field_path}` for server-computed select options.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct OptionsRequest {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub record: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub action: Option<String>,
    pub form: Map<String, Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub item: Option<Map<String, Value>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub item_index: Vec<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub q: Option<String>,
}

/// Body of `POST` and `PATCH` on `_records`: form field values.
pub type RecordInput = Map<String, Value>;

/// Body of `PATCH {path}/_records/{resource}/{key}/_cell`: single inline cell update.
#[derive(Clone, Debug, PartialEq)]
pub struct CellUpdateRequest {
    pub column: String,
    pub value: Value,
    pub expected_version: Option<String>,
}

impl Serialize for CellUpdateRequest {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeMap;
        let len = if self.expected_version.is_some() { 3 } else { 2 };
        let mut map = serializer.serialize_map(Some(len))?;
        map.serialize_entry("column", &self.column)?;
        map.serialize_entry("value", &self.value)?;
        if let Some(expected_version) = &self.expected_version {
            map.serialize_entry("expected_version", expected_version)?;
        }
        map.end()
    }
}

impl<'de> Deserialize<'de> for CellUpdateRequest {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let obj = Map::<String, Value>::deserialize(deserializer)?;
        for key in obj.keys() {
            if key != "column" && key != "value" && key != "expected_version" {
                return Err(serde::de::Error::unknown_field(
                    key,
                    &["column", "value", "expected_version"],
                ));
            }
        }
        let Some(raw_col) = obj.get("column") else {
            return Err(serde::de::Error::missing_field("column"));
        };
        let Some(column) = raw_col.as_str() else {
            return Err(serde::de::Error::custom("`column` must be a string"));
        };
        let Some(value) = obj.get("value").cloned() else {
            return Err(serde::de::Error::missing_field("value"));
        };
        if matches!(value, Value::Array(_) | Value::Object(_)) {
            return Err(serde::de::Error::custom(
                "`value` must be a JSON scalar (string, number, boolean, or null)",
            ));
        }
        let expected_version = match obj.get("expected_version") {
            None => None,
            Some(Value::String(s)) => Some(s.clone()),
            Some(_) => return Err(serde::de::Error::custom("`expected_version` must be a string")),
        };
        Ok(Self {
            column: column.to_owned(),
            value,
            expected_version,
        })
    }
}

/// One selectable working-context item returned by an application's `context_picker` endpoint.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ContextOption {
    pub value: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

impl ContextOption {
    /// Creates a working-context option with wire `value` (1 to 64 chars) and display `label` (1 to 120 chars).
    #[must_use]
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            note: None,
        }
    }

    /// Optional secondary note shown beside the option label, 1 to 120 characters.
    #[must_use]
    pub fn note(mut self, note: impl Into<String>) -> Self {
        self.note = Some(note.into());
        self
    }
}

/// `200` JSON body of `GET {context_picker.endpoint}`: current context selection (`None` means all contexts when
/// `all_label` is set) and selectable items.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ContextChoices {
    pub value: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub all_label: Option<String>,
    pub options: Vec<ContextOption>,
}
