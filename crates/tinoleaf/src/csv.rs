//! CSV export and import builders (`CsvExport`, `CsvImport`) attached to a resource [`Table`](crate::Table).
//!
//! Building a CSV exporter or importer only stores configuration and policy closures; `Panel::check`
//! verifies authorization callbacks, row/size bounds, and import columns at startup. HTTP endpoints and
//! per-user schema emission are wired by the server layer.

use std::any::{Any, TypeId};
use std::collections::BTreeMap;
use std::fmt;
use std::future::Future;
use std::marker::PhantomData;
use std::sync::Arc;

use serde::Serialize;

use crate::resource::BoxFuture;
use crate::schema::{self, CsvExportSpec, CsvImportColumn, CsvImportSpec, FilterQuery, Sort};

/// Default maximum rows exported in a single CSV download.
pub const DEFAULT_CSV_EXPORT_MAX_ROWS: u32 = 10_000;
/// Default maximum rows accepted in a single CSV import upload.
pub const DEFAULT_CSV_IMPORT_MAX_ROWS: u32 = 1_000;
/// Default maximum CSV upload size in kilobytes (2 MiB).
pub const DEFAULT_CSV_IMPORT_MAX_KB: u32 = 2_048;
/// Hard upper bound for `max_rows` on both CSV export and CSV import (schema v1.4).
pub const MAX_CSV_ROWS: u32 = 50_000;
/// Hard upper bound for `max_kilobytes` on CSV import (10 MiB, schema v1.4).
pub const MAX_CSV_IMPORT_KB: u32 = 10_240;

type UserPolicyFn<U> = Arc<dyn Fn(&U) -> bool + Send + Sync>;
type ExportedFn<U> = Arc<dyn for<'a> Fn(&'a U, ExportReport) -> BoxFuture<'a, laravel::Result<()>> + Send + Sync>;

/// What a CSV export holds, given to [`CsvExport::on_exported`] before the file is sent.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[non_exhaustive]
pub struct ExportReport {
    /// Records in the file, without the header line.
    pub rows: u64,
    /// `true` when the file holds the full values of the table's masked columns (`?unmasked=1`, allowed by
    /// [`CsvExport::can_export_unmasked`]); `false` when they are masked, or when the table masks none.
    pub unmasked: bool,
    /// Keys of the rows the user selected; empty when the file holds every row the list matched.
    pub ids: Vec<String>,
    /// The open tab, the default one included; `None` on a table without tabs.
    pub tab: Option<String>,
    /// The search text; empty when there is none.
    pub search: String,
    /// Values of the filters in use, by filter name, as in the page address.
    pub filters: BTreeMap<String, String>,
    /// The advanced filter in use.
    pub rules: Option<FilterQuery>,
    /// `with` or `only` when the list shows records in the trash.
    pub trashed: Option<String>,
    /// The order of the rows: the user's, else the default one of the tab or the table.
    pub sort: Sort,
}

/// An `async fn(&U, ExportReport) -> laravel::Result<()>`, as [`CsvExport::on_exported`] takes it.
pub trait ExportedHook<'a, U: 'a>: Send + Sync {
    type Future: Future<Output = laravel::Result<()>> + Send + 'a;

    fn call(&self, user: &'a U, report: ExportReport) -> Self::Future;
}

impl<'a, U: 'a, F, Fut> ExportedHook<'a, U> for F
where
    F: Fn(&'a U, ExportReport) -> Fut + Send + Sync,
    Fut: Future<Output = laravel::Result<()>> + Send + 'a,
{
    type Future = Fut;

    fn call(&self, user: &'a U, report: ExportReport) -> Fut {
        self(user, report)
    }
}

/// CSV export configuration for a resource table (`Table::export_csv`).
///
/// By default, exports the columns declared on the [`Table`](crate::Table).
/// `can_export` is required and checked at boot (`Panel::check`).
pub struct CsvExport<U> {
    filename: Option<String>,
    max_rows: u32,
    can_export: Option<UserPolicyFn<U>>,
    can_export_unmasked: Option<UserPolicyFn<U>>,
    on_exported: Option<ExportedFn<U>>,
}

impl<U> Clone for CsvExport<U> {
    fn clone(&self) -> Self {
        Self {
            filename: self.filename.clone(),
            max_rows: self.max_rows,
            can_export: self.can_export.clone(),
            can_export_unmasked: self.can_export_unmasked.clone(),
            on_exported: self.on_exported.clone(),
        }
    }
}

impl<U> Default for CsvExport<U> {
    fn default() -> Self {
        Self::make()
    }
}

impl<U> fmt::Debug for CsvExport<U> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("CsvExport")
            .field("filename", &self.filename)
            .field("max_rows", &self.max_rows)
            .field("has_can_export", &self.can_export.is_some())
            .field("has_can_export_unmasked", &self.can_export_unmasked.is_some())
            .field("has_on_exported", &self.on_exported.is_some())
            .finish()
    }
}

impl<U> CsvExport<U> {
    /// Creates a CSV export builder with default `max_rows` (`10_000`) and no custom filename.
    pub fn make() -> Self {
        Self {
            filename: None,
            max_rows: DEFAULT_CSV_EXPORT_MAX_ROWS,
            can_export: None,
            can_export_unmasked: None,
            on_exported: None,
        }
    }

    /// Download file name suggested in `Content-Disposition`, such as `"don-hang.csv"`.
    #[must_use]
    pub fn filename(mut self, filename: impl Into<String>) -> Self {
        self.filename = Some(filename.into());
        self
    }

    /// Maximum number of rows exported in one download (`1..=50_000`). Default `10_000`.
    #[must_use]
    pub fn max_rows(mut self, max_rows: u32) -> Self {
        self.max_rows = max_rows;
        self
    }

    /// Policy deciding whether `user` may export rows from this table.
    /// Required: omitting it fails `Panel::check()`.
    #[must_use]
    pub fn can_export<F>(mut self, f: F) -> Self
    where
        F: Fn(&U) -> bool + Send + Sync + 'static,
    {
        self.can_export = Some(Arc::new(f));
        self
    }

    /// Optional policy deciding whether `user` may export unmasked values (`GET /_export/{resource}?unmasked=1`)
    /// when the table declares masked columns. Denies by default when omitted.
    #[must_use]
    pub fn can_export_unmasked<F>(mut self, f: F) -> Self
    where
        F: Fn(&U) -> bool + Send + Sync + 'static,
    {
        self.can_export_unmasked = Some(Arc::new(f));
        self
    }

    /// Runs `hook` once the file is complete and before it is sent, for example to write an audit entry:
    ///
    /// ```ignore
    /// async fn record_export(user: &User, report: ExportReport) -> laravel::Result<()> {
    ///     audit::exported(user.id, report.rows, report.unmasked).await
    /// }
    ///
    /// CsvExport::make().can_export(Policy::export).on_exported(record_export)
    /// ```
    ///
    /// When the hook returns an error the user gets that error and no file. No database transaction is open
    /// while it runs.
    #[must_use]
    pub fn on_exported<F>(mut self, hook: F) -> Self
    where
        U: 'static,
        F: for<'a> ExportedHook<'a, U> + 'static,
    {
        self.on_exported = Some(Arc::new(move |user, report| Box::pin(hook.call(user, report))));
        self
    }

    /// Builds the static schema v1 `CsvExportSpec`.
    /// The server emits it on `Table.csv_export` only when `can_export(user)` allows the user.
    pub fn to_spec(&self) -> CsvExportSpec {
        CsvExportSpec {
            filename: self.filename.clone(),
            max_rows: self.max_rows,
            can_export_unmasked: false,
        }
    }
}

/// CSV import configuration for a resource table (`Table::import_csv`).
///
/// `can_import` is required and checked at boot (`Panel::check`), together with row/size limits
/// and column validation against `Resource::form` and the sensitive-field list.
pub struct CsvImport<M, U> {
    max_rows: u32,
    max_kb: u32,
    columns: Vec<CsvImportColumn>,
    can_import: Option<UserPolicyFn<U>>,
    model: PhantomData<fn() -> M>,
}

impl<M, U> Clone for CsvImport<M, U> {
    fn clone(&self) -> Self {
        Self {
            max_rows: self.max_rows,
            max_kb: self.max_kb,
            columns: self.columns.clone(),
            can_import: self.can_import.clone(),
            model: PhantomData,
        }
    }
}

impl<M, U> Default for CsvImport<M, U> {
    fn default() -> Self {
        Self::make()
    }
}

impl<M, U> fmt::Debug for CsvImport<M, U> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("CsvImport")
            .field("max_rows", &self.max_rows)
            .field("max_kb", &self.max_kb)
            .field("columns", &self.columns)
            .field("has_can_import", &self.can_import.is_some())
            .finish()
    }
}

impl<M, U> CsvImport<M, U> {
    /// Creates a CSV import builder with default `max_rows` (`1_000`) and `max_kilobytes` (`2_048`).
    pub fn make() -> Self {
        Self {
            max_rows: DEFAULT_CSV_IMPORT_MAX_ROWS,
            max_kb: DEFAULT_CSV_IMPORT_MAX_KB,
            columns: Vec::new(),
            can_import: None,
            model: PhantomData,
        }
    }

    /// Maximum number of data rows accepted in one upload (`1..=50_000`). Default `1_000`.
    #[must_use]
    pub fn max_rows(mut self, max_rows: u32) -> Self {
        self.max_rows = max_rows;
        self
    }

    /// Maximum CSV upload size in kilobytes (`1..=10_240`). Default `2_048`.
    #[must_use]
    pub fn max_kilobytes(mut self, max_kb: u32) -> Self {
        self.max_kb = max_kb;
        self
    }

    /// Policy deciding whether `user` may download the CSV template and import rows.
    /// Required: omitting it fails `Panel::check()`.
    #[must_use]
    pub fn can_import<F>(mut self, f: F) -> Self
    where
        F: Fn(&U) -> bool + Send + Sync + 'static,
    {
        self.can_import = Some(Arc::new(f));
        self
    }

    /// Declares one accepted CSV column mapped to create-form field `name`, shown as `label` in the template.
    #[must_use]
    pub fn column(mut self, name: impl Into<String>, label: impl Into<String>, required: bool) -> Self {
        self.columns.push(CsvImportColumn {
            name: name.into(),
            label: label.into(),
            required,
        });
        self
    }

    /// Builds the static schema v1 `CsvImportSpec`.
    /// The server emits it on `Table.csv_import` only when both `can_import(user)` and `can_create(user)` allow the user.
    pub fn to_spec(&self) -> CsvImportSpec {
        CsvImportSpec {
            max_rows: self.max_rows,
            max_kb: self.max_kb,
            columns: self.columns.clone(),
        }
    }
}

/// Type-erased CSV export configuration stored inside `Table<M>` so `Table<M>` remains generic only over `M`.
#[derive(Clone)]
pub(crate) struct ErasedCsvExport {
    pub(crate) spec: schema::CsvExportSpec,
    pub(crate) has_can_export: bool,
    pub(crate) user_type: (TypeId, &'static str),
    can_export: Option<Arc<dyn Any + Send + Sync>>,
    can_export_unmasked: Option<Arc<dyn Any + Send + Sync>>,
    on_exported: Option<Arc<dyn Any + Send + Sync>>,
}

impl fmt::Debug for ErasedCsvExport {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ErasedCsvExport")
            .field("spec", &self.spec)
            .field("has_can_export", &self.has_can_export)
            .field("user_type", &self.user_type.1)
            .finish()
    }
}

impl ErasedCsvExport {
    pub(crate) fn from_builder<U: Send + Sync + 'static>(export: CsvExport<U>) -> Self {
        let spec = export.to_spec();
        let has_can_export = export.can_export.is_some();
        let can_export = export.can_export.map(|cb| Arc::new(cb) as Arc<dyn Any + Send + Sync>);
        let can_export_unmasked = export
            .can_export_unmasked
            .map(|cb| Arc::new(cb) as Arc<dyn Any + Send + Sync>);
        let on_exported = export
            .on_exported
            .map(|hook| Arc::new(hook) as Arc<dyn Any + Send + Sync>);
        Self {
            spec,
            has_can_export,
            user_type: (TypeId::of::<U>(), std::any::type_name::<U>()),
            can_export,
            can_export_unmasked,
            on_exported,
        }
    }

    /// Runs the `on_exported` hook, if any. `Panel::check` made sure it takes the panel's user type.
    pub(crate) async fn exported<U: Send + Sync + 'static>(
        &self,
        user: &U,
        report: ExportReport,
    ) -> laravel::Result<()> {
        let Some(hook) = &self.on_exported else {
            return Ok(());
        };
        let hook = hook
            .downcast_ref::<ExportedFn<U>>()
            .ok_or_else(|| laravel::abort_with(500, "Mismatched on_exported hook type."))?;
        hook(user, report).await
    }

    /// Static schema specification for `_schema` emission after policy gating.
    pub(crate) fn spec(&self) -> &schema::CsvExportSpec {
        &self.spec
    }

    /// Evaluates the configured `can_export` policy for `user`; denies by default if missing or mismatched.
    pub(crate) fn can_export<U: 'static>(&self, user: &U) -> bool {
        self.can_export
            .as_ref()
            .and_then(|cb| cb.downcast_ref::<UserPolicyFn<U>>())
            .is_some_and(|cb| cb(user))
    }

    /// Evaluates the optional `can_export_unmasked` policy for `user`; denies by default if omitted.
    pub(crate) fn can_export_unmasked<U: 'static>(&self, user: &U) -> bool {
        self.can_export_unmasked
            .as_ref()
            .and_then(|cb| cb.downcast_ref::<UserPolicyFn<U>>())
            .is_some_and(|cb| cb(user))
    }
}

/// Type-erased CSV import configuration stored inside `Table<M>` so `Table<M>` remains generic only over `M`.
#[derive(Clone)]
pub(crate) struct ErasedCsvImport {
    pub(crate) spec: schema::CsvImportSpec,
    pub(crate) has_can_import: bool,
    pub(crate) user_type: (TypeId, &'static str),
    can_import: Option<Arc<dyn Any + Send + Sync>>,
}

impl fmt::Debug for ErasedCsvImport {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ErasedCsvImport")
            .field("spec", &self.spec)
            .field("has_can_import", &self.has_can_import)
            .field("user_type", &self.user_type.1)
            .finish()
    }
}

impl ErasedCsvImport {
    pub(crate) fn from_builder<M: 'static, U: Send + Sync + 'static>(import: CsvImport<M, U>) -> Self {
        let spec = import.to_spec();
        let has_can_import = import.can_import.is_some();
        let can_import = import.can_import.map(|cb| Arc::new(cb) as Arc<dyn Any + Send + Sync>);
        Self {
            spec,
            has_can_import,
            user_type: (TypeId::of::<U>(), std::any::type_name::<U>()),
            can_import,
        }
    }

    /// Static schema specification for `_schema` emission after policy gating.
    pub(crate) fn spec(&self) -> &schema::CsvImportSpec {
        &self.spec
    }

    /// Evaluates the configured `can_import` policy for `user`; denies by default if missing or mismatched.
    pub(crate) fn can_import<U: 'static>(&self, user: &U) -> bool {
        self.can_import
            .as_ref()
            .and_then(|cb| cb.downcast_ref::<UserPolicyFn<U>>())
            .is_some_and(|cb| cb(user))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TestModel;
    struct TestUser {
        admin: bool,
    }

    #[test]
    fn csv_export_builder_defaults_spec_and_policy() {
        let export = CsvExport::make()
            .filename("don-hang.csv")
            .max_rows(5_000)
            .can_export(|u: &TestUser| u.admin);

        assert_eq!(
            export.to_spec(),
            CsvExportSpec {
                filename: Some("don-hang.csv".into()),
                max_rows: 5_000,
                can_export_unmasked: false,
            }
        );

        let erased = ErasedCsvExport::from_builder(export);
        assert!(erased.has_can_export);
        assert!(erased.can_export(&TestUser { admin: true }));
        assert!(!erased.can_export(&TestUser { admin: false }));

        let default_export = CsvExport::<TestUser>::make();
        assert_eq!(default_export.to_spec().max_rows, DEFAULT_CSV_EXPORT_MAX_ROWS);
        assert_eq!(default_export.to_spec().filename, None);
        let erased_default = ErasedCsvExport::from_builder(default_export);
        assert!(!erased_default.has_can_export);
        assert!(!erased_default.can_export(&TestUser { admin: true }));
    }

    #[test]
    fn csv_import_builder_defaults_spec_and_policy() {
        let import = CsvImport::<TestModel, TestUser>::make()
            .max_rows(1_000)
            .max_kilobytes(2_048)
            .can_import(|u: &TestUser| u.admin)
            .column("name", "Tên sản phẩm", true)
            .column("stock", "Tồn kho", false);

        assert_eq!(
            import.to_spec(),
            CsvImportSpec {
                max_rows: 1_000,
                max_kb: 2_048,
                columns: vec![
                    CsvImportColumn {
                        name: "name".into(),
                        label: "Tên sản phẩm".into(),
                        required: true,
                    },
                    CsvImportColumn {
                        name: "stock".into(),
                        label: "Tồn kho".into(),
                        required: false,
                    },
                ],
            }
        );

        let erased = ErasedCsvImport::from_builder(import);
        assert!(erased.has_can_import);
        assert!(erased.can_import(&TestUser { admin: true }));
        assert!(!erased.can_import(&TestUser { admin: false }));
    }
}
