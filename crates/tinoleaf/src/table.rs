use std::marker::PhantomData;

use laravel::model::{Column, Model};

use crate::action::{
    ErasedBulkAction, ErasedHeaderAction, ErasedRecordAction, ErasedTableAction, TableBulkAction, TableBulkActionKind,
    TableHeaderAction, TableRowAction, TableRowActionKind,
};
use crate::column::{ColumnSpec, TableColumn};
use crate::csv::{CsvExport, CsvImport, ErasedCsvExport, ErasedCsvImport};
use crate::filter::{FilterSpec, TableFilter};
use crate::schema::{self, BulkAction, EmptyState, RowAction, Sort, SortDirection};

/// The list page of a resource of model `M`:
///
/// ```ignore
/// table
///     .column(TextColumn::make(Product::name).label("Sản phẩm").searchable().sortable())
///     .column(MoneyColumn::make(Product::price).currency("VND"))
///     .filter(TernaryFilter::make(Product::visible))
///     .action(EditAction)
///     .action(DeleteAction)
///     .bulk_action(BulkDeleteAction)
/// ```
///
/// Only data: building a table reads no database. Values are checked when the panel boots.
#[derive(Clone, Debug)]
pub struct Table<M> {
    columns: Vec<ColumnSpec>,
    filters: Vec<FilterSpec>,
    actions: Vec<RowAction>,
    custom_row_actions: Vec<ErasedTableAction>,
    bulk_actions: Vec<BulkAction>,
    custom_bulk_actions: Vec<ErasedTableAction>,
    header_actions: Vec<ErasedTableAction>,
    default_sort: Option<Sort>,
    /// The model column of `default_sort`, for the server's `order by`.
    default_sort_column: Option<&'static str>,
    per_page: Option<u32>,
    empty_state: Option<EmptyState>,
    csv_export: Option<ErasedCsvExport>,
    csv_import: Option<ErasedCsvImport>,
    model: PhantomData<fn() -> M>,
}

impl<M> Default for Table<M> {
    fn default() -> Self {
        Self {
            columns: Vec::new(),
            filters: Vec::new(),
            actions: Vec::new(),
            custom_row_actions: Vec::new(),
            bulk_actions: Vec::new(),
            custom_bulk_actions: Vec::new(),
            header_actions: Vec::new(),
            default_sort: None,
            default_sort_column: None,
            per_page: None,
            empty_state: None,
            csv_export: None,
            csv_import: None,
            model: PhantomData,
        }
    }
}

impl<M: Model> Table<M> {
    pub fn new() -> Self {
        Self::default()
    }

    #[must_use]
    pub fn column(mut self, column: impl Into<TableColumn<M>>) -> Self {
        self.columns.push(column.into().spec);
        self
    }

    #[must_use]
    pub fn filter(mut self, filter: impl Into<TableFilter<M>>) -> Self {
        self.filters.push(filter.into().spec);
        self
    }

    /// A button on each row: [`ViewAction`](crate::ViewAction), [`EditAction`](crate::EditAction),
    /// [`DeleteAction`](crate::DeleteAction), [`RestoreAction`](crate::RestoreAction),
    /// [`ForceDeleteAction`](crate::ForceDeleteAction), or a custom [`Action`](crate::Action).
    #[must_use]
    pub fn action(mut self, action: impl Into<TableRowAction<M>>) -> Self {
        match action.into().kind {
            TableRowActionKind::Builtin(builtin) => self.actions.push(builtin),
            TableRowActionKind::Custom(custom) => {
                self.actions.push(RowAction::Custom(custom.schema.clone()));
                self.custom_row_actions.push(custom);
            }
        }
        self
    }

    /// A button for the selected rows: [`BulkDeleteAction`](crate::BulkDeleteAction),
    /// [`BulkRestoreAction`](crate::BulkRestoreAction), [`BulkForceDeleteAction`](crate::BulkForceDeleteAction),
    /// or a custom [`BulkCustomAction`](crate::BulkCustomAction).
    #[must_use]
    pub fn bulk_action(mut self, action: impl Into<TableBulkAction<M>>) -> Self {
        match action.into().kind {
            TableBulkActionKind::Builtin(builtin) => self.bulk_actions.push(builtin),
            TableBulkActionKind::Custom(custom) => {
                self.bulk_actions.push(BulkAction::Custom(custom.schema.clone()));
                self.custom_bulk_actions.push(custom);
            }
        }
        self
    }

    /// A button in the list page header: [`HeaderAction`](crate::HeaderAction).
    #[must_use]
    pub fn header_action(mut self, action: impl Into<TableHeaderAction>) -> Self {
        self.header_actions.push(action.into().action);
        self
    }

    /// Order of the rows until the user sorts. Default: by key, newest first.
    #[must_use]
    pub fn default_sort<T>(mut self, column: Column<M, T>, direction: SortDirection) -> Self {
        self.default_sort = Some(Sort {
            column: column.name().to_owned(),
            direction,
        });
        self.default_sort_column = Some(column.name());
        self
    }

    /// Rows per page: 10, 25, 50 or 100. Default 25.
    #[must_use]
    pub fn per_page(mut self, per_page: u32) -> Self {
        self.per_page = Some(per_page);
        self
    }

    /// Text shown when there is no row, such as "Chưa có sản phẩm".
    #[must_use]
    pub fn empty_state(mut self, title: impl Into<String>, description: Option<&str>) -> Self {
        self.empty_state = Some(EmptyState {
            title: title.into(),
            description: description.map(str::to_owned),
        });
        self
    }

    /// Enables CSV export on this table. By default, exports the columns declared on the table.
    #[must_use]
    pub fn export_csv<U: Send + Sync + 'static>(mut self, export: CsvExport<U>) -> Self {
        self.csv_export = Some(ErasedCsvExport::from_builder(export));
        self
    }

    /// Enables CSV import on this table.
    #[must_use]
    pub fn import_csv<U: Send + Sync + 'static>(mut self, import: CsvImport<M, U>) -> Self {
        self.csv_import = Some(ErasedCsvImport::from_builder(import));
        self
    }

    /// The table as schema v1.
    pub fn schema(&self) -> schema::Table {
        self.clone().into_spec().schema
    }

    pub(crate) fn into_spec(self) -> TableSpec {
        let header_schemas = self.header_actions.iter().map(|a| a.schema.clone()).collect();
        let schema = schema::Table {
            columns: self.columns.iter().map(|c| c.schema.clone()).collect(),
            filters: self.filters.iter().map(|f| f.schema.clone()).collect(),
            actions: self.actions,
            bulk_actions: self.bulk_actions,
            header_actions: header_schemas,
            default_sort: self.default_sort,
            per_page: self.per_page,
            empty_state: self.empty_state,
            soft_deletes: false,
            csv_export: None,
            csv_import: None,
            reorderable: false,
        };
        TableSpec {
            schema,
            columns: self.columns,
            filters: self.filters,
            custom_row_actions: self.custom_row_actions,
            custom_bulk_actions: self.custom_bulk_actions,
            header_actions: self.header_actions,
            default_sort_column: self.default_sort_column,
            csv_export: self.csv_export,
            csv_import: self.csv_import,
        }
    }
}

/// A table without its model type, as a panel keeps it: the schema plus what the server needs (row keys,
/// relationships, filters, custom action handlers, CSV export/import policies).
#[derive(Clone, Debug)]
pub(crate) struct TableSpec {
    pub(crate) schema: schema::Table,
    pub(crate) columns: Vec<ColumnSpec>,
    pub(crate) filters: Vec<FilterSpec>,
    pub(crate) custom_row_actions: Vec<ErasedTableAction>,
    pub(crate) custom_bulk_actions: Vec<ErasedTableAction>,
    pub(crate) header_actions: Vec<ErasedTableAction>,
    pub(crate) default_sort_column: Option<&'static str>,
    pub(crate) csv_export: Option<ErasedCsvExport>,
    pub(crate) csv_import: Option<ErasedCsvImport>,
}

#[allow(dead_code)] // Typed lookups used by the HTTP action dispatcher, row capability projection, and options endpoint.
impl TableSpec {
    pub(crate) fn row_actions<M: 'static, U: 'static>(&self) -> Vec<std::sync::Arc<dyn ErasedRecordAction<M, U>>> {
        self.custom_row_actions
            .iter()
            .filter_map(|action| action.as_record::<M, U>().cloned())
            .collect()
    }

    pub(crate) fn find_row_action<M: 'static, U: 'static>(
        &self,
        name: &str,
    ) -> Option<std::sync::Arc<dyn ErasedRecordAction<M, U>>> {
        self.custom_row_actions
            .iter()
            .find(|action| action.schema.name == name)
            .and_then(|action| action.as_record::<M, U>().cloned())
    }

    pub(crate) fn find_bulk_action<M: 'static, U: 'static>(
        &self,
        name: &str,
    ) -> Option<std::sync::Arc<dyn ErasedBulkAction<M, U>>> {
        self.custom_bulk_actions
            .iter()
            .find(|action| action.schema.name == name)
            .and_then(|action| action.as_bulk::<M, U>().cloned())
    }

    pub(crate) fn find_header_action<U: 'static>(
        &self,
        name: &str,
    ) -> Option<std::sync::Arc<dyn ErasedHeaderAction<U>>> {
        self.header_actions
            .iter()
            .find(|action| action.schema.name == name)
            .and_then(|action| action.as_header::<U>().cloned())
    }
}
