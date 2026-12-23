//! `_export` and `_import` (`schema/v1/http-contract.md` §4): the rows a user sees as CSV, and CSV rows in
//! through the create form's input. Permissions come before anything else is read: `can_view_any` and
//! `can_export` before the query, `can_create` and `can_import` before the file (`403` beats `413` and
//! `422`). An export goes through the `_rows` pipeline of `R::query(user)`, writes only the declared
//! columns and makes every formula-like text cell inert. An import checks each row like a create request
//! (`CreateInput`, `check_relations`, `in_scope`) in one transaction: one bad row and nothing is kept.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::fmt;

use laravel::auth::{Auth, Authenticatable};
use laravel::db::col;
use laravel::http::{Download, IntoResponse, Json, Request, Response, StatusCode, UploadedFile};
use laravel::model::Model;
use laravel::rate_limit::{self, Limit};
use laravel::routing::Params;
use laravel::time::ToSpan;
use laravel::validation::{InvalidInput, Validate, ValidationError, invalid};
use serde::Deserialize;
use serde_json::{Map, Value};
use std::sync::Arc;

use super::options::{self, PendingOptionCheck, extract_option_values};
use super::records::{check_field_relations, in_scope, save_joins};
use super::rows::{self, RowsQuery};
use super::support::{current_user, forbidden, not_found, parse_key, text, transaction};
use crate::column::ColumnSpec;
use crate::csv::ExportReport;
use crate::form::Form;
use crate::i18n::{Text, csv as message};
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{
    ColumnKind, CsvImportFailed, CsvImportResult, CsvImportRowError, CsvImportSpec, FieldKind, Locale, Notification,
    NotificationStatus,
};
use crate::search::qualified;
use crate::table::Table;
use crate::validation_text::translate_invalid_input;
use crate::vn_rules::{invalid_unmasked_message, normalize_vn_text, vn_error_message};

const CONTENT_TYPE: &str = "text/csv; charset=utf-8";
/// The UTF-8 byte order mark: Excel on Windows reads a file without it in the system code page.
const BOM: &[u8] = b"\xEF\xBB\xBF";
/// Records read from the database at a time while exporting.
const EXPORT_BATCH: u64 = 500;
/// Row errors listed in a failed import's answer.
const MAX_ROW_ERRORS: usize = 50;
/// Keys `ids[]` may name.
const MAX_IDS: usize = 100;
/// Error key of a row that fails as a whole rather than on one column.
const ROW_KEY: &str = "_row";

/// Exports and imports of one user: each reads or writes up to thousands of rows.
fn limit() -> Limit {
    Limit::per(10, 1.minutes())
}

async fn take_attempt<U: Authenticatable>(panel: &Panel<U>, user: &U) -> laravel::Result<()> {
    let id = super::auth::auth_id_text(user)?;
    rate_limit::attempt(&format!("tinoleaf:{}:csv:{id}", panel.id), limit()).await??;
    Ok(())
}

/// The selected rows of `_export`, instead of every row the list query matches.
#[laravel::query]
pub(crate) struct ExportIds {
    pub ids: Option<Vec<String>>,
}

#[laravel::query]
pub(crate) struct ExportUnmasked {
    pub unmasked: Option<Value>,
}

fn classify_unmasked_param(raw: Option<&Value>) -> Result<bool, ()> {
    match raw {
        None | Some(Value::Null) => Ok(false),
        Some(Value::Bool(b)) => Ok(*b),
        Some(Value::Number(n)) => match n.as_i64() {
            Some(0) => Ok(false),
            Some(1) => Ok(true),
            _ => Err(()),
        },
        Some(Value::String(s)) => match s.trim() {
            "" | "0" | "false" => Ok(false),
            "1" | "true" => Ok(true),
            _ => Err(()),
        },
        Some(Value::Array(_) | Value::Object(_)) => Err(()),
    }
}

pub(crate) async fn export<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(slug): Params<String>,
    request: Request,
) -> laravel::Result<Response> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let table = resource.table();
    let export = table.csv_export.as_ref().ok_or_else(not_found)?;
    if !resource.can_view_any(&user) || !export.can_export(&user) {
        return Err(forbidden());
    }
    let ExportUnmasked { unmasked: raw_unmasked } = request.query().await?;
    let parsed_unmasked = classify_unmasked_param(raw_unmasked.as_ref());
    // 403 must always beat 429 and 422 when an unauthorized user supplies a non-false `unmasked` parameter.
    if parsed_unmasked != Ok(false) && !export.can_export_unmasked(&user) {
        return Err(forbidden());
    }
    take_attempt(&panel, &user).await?;
    let Ok(want_unmasked) = parsed_unmasked else {
        invalid!(unmasked => invalid_unmasked_message(panel.locale));
    };
    let query: RowsQuery = request.query().await?;
    let ExportIds { ids } = request.query().await?;
    if ids.as_ref().is_some_and(|ids| !(1..=MAX_IDS).contains(&ids.len())) {
        invalid!(ids => Text::IdsCount.get(panel.locale));
    }
    let spec = export.spec();
    let (csv, report) = resource
        .export_csv(&panel, &user, query, ids, spec.max_rows, want_unmasked)
        .await?;
    // Before the file leaves the server: a refused or failed record of the export means no export.
    export.exported(&user, report).await?;
    let filename = spec.filename.clone().unwrap_or_else(|| format!("{slug}.csv"));
    Ok(Download::new(filename, csv).content_type(CONTENT_TYPE).into_response())
}

pub(crate) async fn template<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(slug): Params<String>,
) -> laravel::Result<Response> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let table = resource.table();
    let import = table.csv_import.as_ref().ok_or_else(not_found)?;
    if !resource.can_create(&user) || !import.can_import(&user) {
        return Err(forbidden());
    }
    let mut csv = BOM.to_vec();
    write_record(
        &mut csv,
        import.spec().columns.iter().map(|column| defuse(column.label.clone())),
    );
    Ok(Download::new(format!("{slug}-mau.csv"), csv)
        .content_type(CONTENT_TYPE)
        .into_response())
}

/// Body of `POST _import/{resource}`.
#[derive(Deserialize, Validate)]
#[validate(anyone)]
pub(crate) struct ImportUpload {
    file: Option<UploadedFile>,
}

pub(crate) async fn import<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(slug): Params<String>,
    mut request: Request,
) -> laravel::Result<Response> {
    let user = Arc::new(current_user(&auth).await?);
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let table = resource.table();
    let import = table.csv_import.as_ref().ok_or_else(not_found)?;
    if !resource.can_create(&*user) || !import.can_import(&*user) {
        return Err(forbidden());
    }
    take_attempt(&panel, &*user).await?;
    let locale = panel.locale;
    let spec = import.spec();
    let upload: ImportUpload = request.validate().await?;
    let Some(file) = upload.file else {
        invalid!(file => message::file_missing(locale));
    };
    if file.size() > u64::from(spec.max_kb) * 1024 {
        return Err(laravel::abort_with(
            StatusCode::PAYLOAD_TOO_LARGE,
            message::too_large(locale, spec.max_kb),
        ));
    }
    let rows = read_rows(locale, spec, &file.bytes().await?)?;
    let reply = match resource.import_csv(&panel, user, &mut request, rows).await? {
        Ok(imported) => Json(CsvImportResult {
            imported,
            notification: Notification {
                status: NotificationStatus::Success,
                title: message::imported(locale, imported, &resource.meta().singular_label),
                body: None,
            },
        })
        .into_response(),
        Err(failed) => (StatusCode::UNPROCESSABLE_ENTITY, Json(failed)).into_response(),
    };
    Ok(reply)
}

/// The rows of `R` that `query` matches (or the `ids` it selects), at most `max_rows`, as a CSV file: a
/// header of column labels, then one line per record with the table's declared columns only. Also what the
/// file holds, for `CsvExport::on_exported`.
pub(crate) async fn export_rows<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    query: RowsQuery,
    ids: Option<Vec<String>>,
    max_rows: u32,
    unmasked: bool,
) -> laravel::Result<(Vec<u8>, ExportReport)> {
    let table = R::table(Table::new()).into_spec();
    let mut builder = R::query(user);
    let selected: Vec<String> = BTreeSet::from_iter(ids.iter().flatten().cloned()).into_iter().collect();
    if ids.is_some() {
        let keys = selected
            .iter()
            .map(|raw| parse_key::<<R::Model as Model>::Key>(raw).ok_or_else(not_found))
            .collect::<laravel::Result<Vec<_>>>()?;
        // Every selected key must name a record the user may see: one outside `query(user)` is `404`.
        if R::query(user).find_many(keys.clone()).await?.len() != keys.len() {
            return Err(not_found());
        }
        let key = col(qualified(
            <R::Model as Model>::META.table,
            <R::Model as Model>::META.key.name(),
        ));
        builder = builder.filter(key.is_in(keys));
    }
    let builder = rows::filtered::<R>(panel, user, &query, &table, builder)?;
    let mut csv = BOM.to_vec();
    write_record(
        &mut csv,
        table.columns.iter().map(|column| defuse(column.schema.label.clone())),
    );
    let max_rows = u64::from(max_rows);
    let mut written = 0;
    while written < max_rows {
        let take = EXPORT_BATCH.min(max_rows - written);
        let models = builder.clone().offset(written).limit(take).get().await?;
        for row in rows::project_with_mask::<R>(panel, user, &table.columns, &models, !unmasked).await? {
            write_record(
                &mut csv,
                table
                    .columns
                    .iter()
                    .map(|column| cell(panel.locale, column, row.values.get(&column.schema.name))),
            );
        }
        written += models.len() as u64;
        if (models.len() as u64) < take {
            break;
        }
    }
    let report = ExportReport {
        rows: written,
        unmasked: unmasked && table.columns.iter().any(|column| column.mask.is_some()),
        ids: selected,
        tab: rows::open_tab(&table, query.tab.as_deref()).map(|tab| tab.schema.slug.clone()),
        search: query.q.trim().to_owned(),
        filters: query
            .filter
            .iter()
            .filter_map(|(name, value)| {
                Some((
                    name.clone(),
                    value.as_str().filter(|value| !value.is_empty())?.to_owned(),
                ))
            })
            .collect(),
        // `filtered` read the same text and accepted it.
        rules: query
            .rules
            .as_ref()
            .and_then(Value::as_str)
            .and_then(|rules| serde_json::from_str(rules).ok()),
        trashed: query
            .trashed
            .clone()
            .filter(|trashed| matches!(trashed.as_str(), "with" | "only")),
        sort: rows::applied_sort::<R>(panel, user, &query, &table)?,
    };
    Ok((csv, report))
}

/// A failed import's answer, carried out of the transaction as its error so that the rows are rolled back.
#[derive(Debug)]
struct RowsFailed(CsvImportFailed);

impl fmt::Display for RowsFailed {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0.message)
    }
}

impl std::error::Error for RowsFailed {}

/// Creates one record of `R` for each row, each checked like a create request, in one transaction: the
/// number created, or the rows that failed (and nothing kept).
pub(crate) async fn import_rows<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    request: &mut Request,
    rows: Vec<(u64, Map<String, Value>)>,
) -> laravel::Result<Result<u64, CsvImportFailed>> {
    let locale = panel.locale;
    let fields = R::form(Form::new()).into_spec().fields;
    let labels: HashMap<String, String> = fields
        .iter()
        .map(|field| (field.schema.name.clone(), field.schema.label.clone()))
        .collect();
    let outcome = transaction::<R::Model, _>(async move || {
        let mut row_errors = Vec::new();
        let mut failed = 0;
        let mut imported = 0;
        for (line, row) in rows {
            // Valid rows are still created after a bad one, so that a later row clashing with them (the
            // same unique value twice in one file) is reported too; the transaction drops them all.
            match import_row::<R>(panel, Arc::clone(&user), &fields, request, row).await? {
                None => imported += 1,
                Some(invalid) => {
                    failed += 1;
                    if row_errors.len() < MAX_ROW_ERRORS {
                        let invalid = translate_invalid_input(locale, &labels, false, &invalid);
                        let errors: BTreeMap<String, Vec<String>> = invalid
                            .errors()
                            .iter()
                            .map(|(field, messages)| (field.clone(), messages.clone()))
                            .collect();
                        row_errors.push(CsvImportRowError { line, errors });
                    }
                }
            }
        }
        if failed > 0 {
            let failed = CsvImportFailed {
                message: message::failed(locale, failed),
                row_errors,
                total_errors: failed as u64,
            };
            return Err(laravel::Error::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                RowsFailed(failed),
            ));
        }
        Ok(imported)
    })
    .await;
    match outcome {
        Ok(imported) => Ok(Ok(imported)),
        Err(error) => match error.downcast_ref::<RowsFailed>() {
            Some(RowsFailed(failed)) => Ok(Err(failed.clone())),
            None => Err(error),
        },
    }
}

/// Checks and creates one row: `None` when created, else its field errors. The row becomes the request's
/// input so that `CreateInput` reads it exactly as it reads a submitted form.
async fn import_row<R: Resource>(
    panel: &Panel<R::User>,
    user: Arc<R::User>,
    fields: &[crate::field::FieldSpec],
    request: &mut Request,
    mut row: Map<String, Value>,
) -> laravel::Result<Option<InvalidInput>> {
    let mut vn_errors = InvalidInput::new();
    for field in fields {
        if field.schema.disabled {
            continue;
        }
        let FieldKind::Text {
            vn_format: Some(fmt),
            phone_e164,
            ..
        } = &field.schema.kind
        else {
            continue;
        };
        let Some(Value::String(raw)) = row.get(&field.schema.name) else {
            continue;
        };
        if raw.trim().is_empty() {
            continue;
        }
        match normalize_vn_text(*fmt, *phone_e164, raw) {
            Ok(normalized) => {
                row.insert(field.schema.name.clone(), Value::String(normalized));
            }
            Err(_) => {
                vn_errors.add(
                    field.schema.name.clone(),
                    vn_error_message(panel.locale, *fmt, &field.schema.label),
                );
            }
        }
    }
    if !vn_errors.errors().is_empty() {
        return Ok(Some(vn_errors));
    }
    let input = row.clone();
    request.transform_input(move |current| {
        current.clear();
        current.extend(input.clone());
    });
    let input: R::CreateInput = match request.validate().await {
        Ok(input) => input,
        Err(ValidationError::Invalid(invalid)) => return Ok(Some(invalid)),
        Err(ValidationError::Failed(error)) => return Err(error),
    };
    if let Err(error) = check_field_relations(panel, &user, fields, &row).await {
        return match error.downcast_ref::<InvalidInput>() {
            Some(invalid) => Ok(Some(invalid.clone())),
            None => Err(error),
        };
    }
    let option_checks: Vec<PendingOptionCheck> = fields
        .iter()
        .filter_map(|field| {
            if field.schema.disabled {
                return None;
            }
            let provider = field.options_provider.as_ref()?;
            let value = row.get(&field.schema.name)?;
            let values = extract_option_values(field, value);
            (!values.is_empty()).then(|| PendingOptionCheck {
                path: field.schema.name.clone(),
                provider: provider.clone(),
                values,
                item: None,
                item_index: Vec::new(),
            })
        })
        .collect();
    if let Err(error) = options::check_field_options(panel.locale, Arc::clone(&user), None, &row, &option_checks).await
    {
        return match error.downcast_ref::<InvalidInput>() {
            Some(invalid) => Ok(Some(invalid.clone())),
            None => Err(error),
        };
    }
    let model = R::create(input).await?;
    save_joins::<R>(panel, &user, fields, &model, &row).await?;
    match in_scope::<R>(&user, &model).await {
        Ok(_) => Ok(None),
        Err(error) if error.status() == StatusCode::FORBIDDEN => Ok(Some(
            InvalidInput::new().with(ROW_KEY, message::out_of_scope(panel.locale)),
        )),
        Err(error) => Err(error),
    }
}

/// The data rows of an uploaded file, each with its line number (the header is line 1) and its non-blank
/// cells by column name. Whole-file problems are `422` on `file`.
fn read_rows(locale: Locale, spec: &CsvImportSpec, bytes: &[u8]) -> laravel::Result<Vec<(u64, Map<String, Value>)>> {
    let bytes = bytes.strip_prefix(BOM).unwrap_or(bytes);
    let Ok(contents) = std::str::from_utf8(bytes) else {
        invalid!(file => message::not_utf8(locale));
    };
    let Some(records) = parse(contents) else {
        invalid!(file => message::malformed(locale));
    };
    let mut records = records.into_iter().zip(1_u64..);
    let Some((header, _)) = records.next() else {
        invalid!(file => message::no_rows(locale));
    };
    let columns = match header_columns(locale, spec, &header) {
        Ok(columns) => columns,
        Err(problem) => invalid!(file => problem),
    };
    let mut rows = Vec::new();
    for (record, line) in records {
        if record.iter().all(|cell| cell.trim().is_empty()) {
            continue;
        }
        if rows.len() == spec.max_rows as usize {
            invalid!(file => message::too_many_rows(locale, spec.max_rows));
        }
        let row = record
            .iter()
            .zip(&columns)
            .filter_map(|(cell, column)| Some((column.clone()?, cell.trim())))
            .filter(|(_, cell)| !cell.is_empty())
            .map(|(name, cell)| (name, Value::String(cell.to_owned())))
            .collect();
        rows.push((line, row));
    }
    if rows.is_empty() {
        invalid!(file => message::no_rows(locale));
    }
    Ok(rows)
}

/// The column name of each header cell (`None` for a blank one). A header names a column by its name or
/// its template label, ignoring case; every required column must be there, and none twice.
fn header_columns(locale: Locale, spec: &CsvImportSpec, header: &[String]) -> Result<Vec<Option<String>>, String> {
    let mut seen = HashSet::new();
    let mut columns = Vec::with_capacity(header.len());
    for cell in header {
        let wanted = cell.trim();
        if wanted.is_empty() {
            columns.push(None);
            continue;
        }
        let lower = wanted.to_lowercase();
        let column = spec
            .columns
            .iter()
            .find(|column| column.name.to_lowercase() == lower || column.label.trim().to_lowercase() == lower)
            .ok_or_else(|| message::unknown_column(locale, wanted))?;
        if !seen.insert(column.name.as_str()) {
            return Err(message::duplicate_column(locale, wanted));
        }
        columns.push(Some(column.name.clone()));
    }
    if let Some(missing) = spec
        .columns
        .iter()
        .find(|column| column.required && !seen.contains(column.name.as_str()))
    {
        return Err(message::missing_column(locale, &missing.label));
    }
    Ok(columns)
}

/// Records of RFC 4180 CSV text: comma-separated cells, `"`-quoted cells that may hold commas, quotes
/// (doubled) and line breaks, lines ended by CRLF, LF or CR. `None` when a quoted cell is never closed.
fn parse(contents: &str) -> Option<Vec<Vec<String>>> {
    let mut records = Vec::new();
    let mut record = Vec::new();
    let mut cell = String::new();
    let mut quoted = false;
    let mut started = false;
    let mut chars = contents.chars().peekable();
    while let Some(c) = chars.next() {
        if quoted {
            match c {
                '"' if chars.peek() == Some(&'"') => {
                    chars.next();
                    cell.push('"');
                }
                '"' => quoted = false,
                _ => cell.push(c),
            }
            continue;
        }
        match c {
            '"' if cell.is_empty() => {
                quoted = true;
                started = true;
            }
            ',' => {
                record.push(std::mem::take(&mut cell));
                started = true;
            }
            '\r' if chars.peek() == Some(&'\n') => {}
            '\r' | '\n' => {
                record.push(std::mem::take(&mut cell));
                records.push(std::mem::take(&mut record));
                started = false;
            }
            _ => {
                cell.push(c);
                started = true;
            }
        }
    }
    if quoted {
        return None;
    }
    if started {
        record.push(cell);
        records.push(record);
    }
    Some(records)
}

/// Appends one CSV line: cells holding a comma, a quote or a line break are quoted, quotes doubled.
fn write_record(csv: &mut Vec<u8>, cells: impl IntoIterator<Item = String>) {
    for (index, cell) in cells.into_iter().enumerate() {
        if index > 0 {
            csv.push(b',');
        }
        if cell.contains([',', '"', '\n', '\r']) {
            csv.push(b'"');
            csv.extend_from_slice(cell.replace('"', "\"\"").as_bytes());
            csv.push(b'"');
        } else {
            csv.extend_from_slice(cell.as_bytes());
        }
    }
    csv.extend_from_slice(b"\r\n");
}

/// The text of one exported cell: a badge's label, `Có`/`Không` for a boolean, list items joined by commas.
fn cell(locale: Locale, column: &ColumnSpec, value: Option<&Value>) -> String {
    let value = match value {
        None | Some(Value::Null) => return String::new(),
        Some(value) => value,
    };
    if let ColumnKind::Badge { options, .. } = &column.schema.kind {
        let raw = text(value);
        if let Some(option) = options.iter().find(|option| option.value == raw) {
            return defuse(option.label.clone());
        }
    }
    match value {
        Value::Bool(value) => message::yes_no(locale, *value).to_owned(),
        Value::Number(number) => number.to_string(),
        Value::Array(items) => defuse(
            items
                .iter()
                .filter(|item| !item.is_null())
                .map(text)
                .collect::<Vec<_>>()
                .join(", "),
        ),
        other => defuse(text(other)),
    }
}

/// A text cell a spreadsheet would run as a formula, made inert with a leading `'`: one that starts (after
/// spaces) with `=`, `+`, `-`, `@`, a tab or a carriage return, unless it is a plain number such as `-12.5`.
/// A phone number such as `+84903123214` is quoted too, which also keeps Excel from turning it into a number.
fn defuse(cell: String) -> String {
    let start = cell.trim_start_matches(' ');
    if start.starts_with(['=', '+', '-', '@', '\t', '\r']) && !is_plain_number(start) {
        format!("'{cell}")
    } else {
        cell
    }
}

fn is_plain_number(text: &str) -> bool {
    let digits = text.strip_prefix('-').unwrap_or(text);
    let (whole, fraction) = match digits.split_once('.') {
        Some((whole, fraction)) => (whole, Some(fraction)),
        None => (digits, None),
    };
    let all_digits = |part: &str| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit());
    all_digits(whole) && fraction.is_none_or(all_digits)
}

#[cfg(test)]
mod tests {
    use super::{defuse, parse, write_record};

    #[test]
    fn formulas_are_made_inert_but_numbers_stay() {
        assert_eq!(defuse("=cmd|'/C calc'!A0".into()), "'=cmd|'/C calc'!A0");
        assert_eq!(defuse("+84903123214".into()), "'+84903123214");
        assert_eq!(defuse("@admin".into()), "'@admin");
        assert_eq!(defuse("  =1+1".into()), "'  =1+1");
        assert_eq!(defuse("\tx".into()), "'\tx");
        assert_eq!(defuse("-12.5".into()), "-12.5");
        assert_eq!(defuse("-".into()), "'-");
        assert_eq!(defuse("Bánh kem".into()), "Bánh kem");
    }

    #[test]
    fn cells_are_quoted_when_needed() {
        let mut csv = Vec::new();
        write_record(&mut csv, ["a,b".to_owned(), "say \"hi\"".to_owned(), "x".to_owned()]);
        assert_eq!(String::from_utf8(csv).unwrap(), "\"a,b\",\"say \"\"hi\"\"\",x\r\n");
    }

    #[test]
    fn quoted_cells_hold_commas_quotes_and_line_breaks() {
        let records = parse("name,note\r\n\"Bánh, kem\",\"dòng 1\ndòng \"\"2\"\"\"\nx,\n").unwrap();
        assert_eq!(
            records,
            vec![
                vec!["name".to_owned(), "note".to_owned()],
                vec!["Bánh, kem".to_owned(), "dòng 1\ndòng \"2\"".to_owned()],
                vec!["x".to_owned(), String::new()],
            ]
        );
        assert_eq!(parse("a,\"b"), None);
    }
}
