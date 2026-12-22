use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::common::{deserialize_const_true, is_false};
use super::response::Notification;

/// CSV export configuration for a table when the current user may export.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CsvExportSpec {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filename: Option<String>,
    pub max_rows: u32,
    /// Current user may request unmasked PII values via `?unmasked=1` (`schema/v1` 1.19); omitted when false.
    #[serde(
        default,
        deserialize_with = "deserialize_const_true",
        skip_serializing_if = "is_false"
    )]
    pub can_export_unmasked: bool,
}

/// One column accepted by a table's CSV importer.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CsvImportColumn {
    pub name: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "is_false")]
    pub required: bool,
}

/// CSV import configuration for a table when the current user may import and create.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CsvImportSpec {
    pub max_rows: u32,
    pub max_kb: u32,
    pub columns: Vec<CsvImportColumn>,
}

/// Body of `200` on `POST {path}/_import/{resource}` when every row succeeded.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CsvImportResult {
    pub imported: u64,
    pub notification: Notification,
}

/// Validation errors for one row of an imported CSV file (line 1 is the header).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CsvImportRowError {
    pub line: u64,
    pub errors: BTreeMap<String, Vec<String>>,
}

/// Body of `422` on `POST {path}/_import/{resource}` when one or more rows failed validation.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CsvImportFailed {
    pub message: String,
    pub row_errors: Vec<CsvImportRowError>,
    pub total_errors: u64,
}
