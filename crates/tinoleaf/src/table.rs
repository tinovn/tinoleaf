use std::marker::PhantomData;

use laravel::model::{Column, Model};

use crate::column::{ColumnSpec, TableColumn};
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
    bulk_actions: Vec<BulkAction>,
    default_sort: Option<Sort>,
    /// The model column of `default_sort`, for the server's `order by`.
    default_sort_column: Option<&'static str>,
    per_page: Option<u32>,
    empty_state: Option<EmptyState>,
    model: PhantomData<fn() -> M>,
}

impl<M> Default for Table<M> {
    fn default() -> Self {
        Self {
            columns: Vec::new(),
            filters: Vec::new(),
            actions: Vec::new(),
            bulk_actions: Vec::new(),
            default_sort: None,
            default_sort_column: None,
            per_page: None,
            empty_state: None,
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

    /// A button on each row: [`ViewAction`](crate::ViewAction), [`EditAction`](crate::EditAction) or
    /// [`DeleteAction`](crate::DeleteAction).
    #[must_use]
    pub fn action(mut self, action: impl Into<RowAction>) -> Self {
        self.actions.push(action.into());
        self
    }

    /// A button for the selected rows: [`BulkDeleteAction`](crate::BulkDeleteAction).
    #[must_use]
    pub fn bulk_action(mut self, action: impl Into<BulkAction>) -> Self {
        self.bulk_actions.push(action.into());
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

    /// The table as schema v1.
    pub fn schema(&self) -> schema::Table {
        self.clone().into_spec().schema
    }

    pub(crate) fn into_spec(self) -> TableSpec {
        let schema = schema::Table {
            columns: self.columns.iter().map(|c| c.schema.clone()).collect(),
            filters: self.filters.iter().map(|f| f.schema.clone()).collect(),
            actions: self.actions,
            bulk_actions: self.bulk_actions,
            header_actions: Vec::new(),
            default_sort: self.default_sort,
            per_page: self.per_page,
            empty_state: self.empty_state,
        };
        TableSpec {
            schema,
            columns: self.columns,
            filters: self.filters,
            default_sort_column: self.default_sort_column,
        }
    }
}

/// A table without its model type, as a panel keeps it: the schema plus what the server needs (row keys,
/// relationships, filters).
#[derive(Clone, Debug)]
pub(crate) struct TableSpec {
    pub(crate) schema: schema::Table,
    pub(crate) columns: Vec<ColumnSpec>,
    pub(crate) filters: Vec<FilterSpec>,
    pub(crate) default_sort_column: Option<&'static str>,
}
