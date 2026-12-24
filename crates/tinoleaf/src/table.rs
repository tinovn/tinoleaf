use std::any::{Any, TypeId};
use std::fmt;
use std::future::Future;
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::db::Builder;
use laravel::model::{Column, Model, UpdateBuilder};

use crate::action::{
    ActionContext, ErasedBulkAction, ErasedHeaderAction, ErasedRecordAction, ErasedTableAction, TableBulkAction,
    TableBulkActionKind, TableHeaderAction, TableRowAction, TableRowActionKind,
};
use crate::column::{ColumnSpec, TableColumn, is_nullable};
use crate::csv::{CsvExport, CsvImport, ErasedCsvExport, ErasedCsvImport};
use crate::filter::advanced::{AdvancedFilterSpec, resolve_advanced_filters};
use crate::filter::{FilterField, FilterSpec, TableFilter};
use crate::form::FormSpec;
use crate::resource::BoxFuture;
use crate::schema::{
    self, BulkAction, Choice, Color, ColumnKind, EditableCellKind, EditableCellSpec, EmptyState, EmptyStateAction,
    FieldKind, Icon, RowAction, SavedViewsCapability, Sort, SortDirection, TableCustomizableSpec, TableDensity,
    TableTabSpec,
};
use crate::value::OrderValue;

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
    /// The columns of the default orders, the table's and each tab's, that may be NULL.
    nullable_sorts: Vec<&'static str>,
    per_page: Option<u32>,
    empty_state: Option<EmptyState>,
    empty_action: Option<EmptyStateAction>,
    csv_export: Option<ErasedCsvExport>,
    csv_import: Option<ErasedCsvImport>,
    reorder: Option<ReorderSpec>,
    before_reorder: Option<ErasedBeforeReorder>,
    auto_advanced_filters: bool,
    explicit_advanced_filters: Vec<AdvancedFilterSpec>,
    customizable: bool,
    default_density: TableDensity,
    default_hidden: Vec<String>,
    locked_columns: Vec<String>,
    tabs: Vec<TabSpec>,
    default_tab: Option<String>,
    saved_views: bool,
    quick_view: bool,
    search: Option<ErasedTableSearch>,
    search_placeholder: Option<String>,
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
            nullable_sorts: Vec::new(),
            per_page: None,
            empty_state: None,
            empty_action: None,
            csv_export: None,
            csv_import: None,
            reorder: None,
            before_reorder: None,
            auto_advanced_filters: false,
            explicit_advanced_filters: Vec::new(),
            customizable: false,
            default_density: TableDensity::Default,
            default_hidden: Vec::new(),
            locked_columns: Vec::new(),
            tabs: Vec::new(),
            default_tab: None,
            saved_views: false,
            quick_view: false,
            search: None,
            search_placeholder: None,
            model: PhantomData,
        }
    }
}

impl<M: Model> Table<M> {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn make() -> Self {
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

    /// Enables the sentence-based advanced filter builder (`?rules=`), automatically exposing
    /// non-sensitive table columns and filters as filterable fields. Additional or overridden
    /// fields can be declared with [`Self::advanced_filter_field`] or [`Self::advanced_filter_fields`].
    #[must_use]
    pub fn advanced_filters(mut self) -> Self {
        self.auto_advanced_filters = true;
        self
    }

    /// Adds (or overrides an auto-derived) field in the table's sentence-based advanced filter
    /// builder (`?rules=`).
    #[must_use]
    pub fn advanced_filter_field(mut self, field: FilterField<M>) -> Self {
        self.explicit_advanced_filters.push(field.spec);
        self
    }

    /// Adds multiple fields to the table's sentence-based advanced filter builder (`?rules=`).
    /// When called without [`Self::advanced_filters`], only these explicit fields are exposed.
    #[must_use]
    pub fn advanced_filter_fields<I>(mut self, fields: I) -> Self
    where
        I: IntoIterator<Item = FilterField<M>>,
    {
        self.explicit_advanced_filters
            .extend(fields.into_iter().map(|f| f.spec));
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

    /// Convenience for `.action(ViewAction)`.
    #[must_use]
    pub fn view_action(self) -> Self {
        self.action(crate::action::ViewAction)
    }

    /// Convenience for `.action(EditAction)`.
    #[must_use]
    pub fn edit_action(self) -> Self {
        self.action(crate::action::EditAction)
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

    /// Order of the rows until the user sorts. Default: by key, newest first. A tab can have its own
    /// ([`TableTab::default_sort`]).
    #[must_use]
    pub fn default_sort<T>(mut self, column: Column<M, T>, direction: SortDirection) -> Self {
        self.default_sort = Some(Sort {
            column: column.name().to_owned(),
            direction,
        });
        self.default_sort_column = Some(column.name());
        self.nullable_sorts.extend(is_nullable::<T>().then_some(column.name()));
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
            action: None,
        });
        self
    }

    /// Primary link button shown below the empty-state description when the table is genuinely
    /// empty (no search, no filter value, not in trash mode).
    ///
    /// Requires `.empty_state(..)` on the same table, a 1–60 character label, and a safe relative
    /// URL (enforced by `Panel::check`).
    #[must_use]
    pub fn empty_action(mut self, label: impl Into<String>, url: impl Into<String>) -> Self {
        self.empty_action = Some(EmptyStateAction {
            label: label.into(),
            url: url.into(),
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

    /// Enables drag-and-drop row reordering backed by integer column `column` (`i16`, `i32`, `i64`,
    /// `u16`, `u32`, `u64`, or `Option<...>`). When no `sort` query parameter is sent, `_rows` sorts
    /// by `column` ascending and then by the primary key.
    #[must_use]
    pub fn reorderable<T: OrderValue>(mut self, column: Column<M, T>) -> Self {
        self.reorder = Some(ReorderSpec::new(column));
        self
    }

    /// Runs `hook` inside the reorder transaction right before updating the order column.
    ///
    /// Receives the [`ActionContext`] and the records in their requested new order. Return a validation
    /// error (`422`) to reject the entire reorder without modifying any row.
    #[must_use]
    pub fn before_reorder<U, F, Fut>(mut self, hook: F) -> Self
    where
        M: Clone,
        U: Send + Sync + 'static,
        F: Fn(ActionContext<U>, Vec<M>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<()>> + Send + 'static,
    {
        self.before_reorder = Some(ErasedBeforeReorder::new::<M, U, F, Fut>(hook));
        self
    }

    /// Enables the "Tùy chỉnh bảng" drawer (column visibility, column order, and row density) with default density.
    #[must_use]
    pub fn customizable(mut self) -> Self {
        self.customizable = true;
        self.default_density = TableDensity::Default;
        self
    }

    /// Enables the "Tùy chỉnh bảng" drawer with compact row density by default.
    #[must_use]
    pub fn customizable_compact(mut self) -> Self {
        self.customizable = true;
        self.default_density = TableDensity::Compact;
        self
    }

    /// Lists declared column names that start hidden until the user turns them on.
    ///
    /// Requires `.customizable()` or `.customizable_compact()` on the same table, and every column name must
    /// match a declared column of this table without overlapping `locked_columns` (enforced by `Panel::check`).
    #[must_use]
    pub fn default_hidden<I, S>(mut self, columns: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        self.default_hidden = columns.into_iter().map(Into::into).collect();
        self
    }

    /// Overrides the columns that cannot be hidden in the customizer drawer (defaults to the first non-image column).
    ///
    /// Requires `.customizable()` or `.customizable_compact()` on the same table (enforced by `Panel::check`).
    #[must_use]
    pub fn locked_columns<I, S>(mut self, columns: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        self.locked_columns = columns.into_iter().map(Into::into).collect();
        self
    }

    /// Adds a developer-defined preset tab to the table's `"Lối tắt"` bar (`?tab=<slug>`, schema/v1 1.16).
    #[must_use]
    pub fn tab<U: 'static>(mut self, tab: TableTab<M, U>) -> Self {
        self.tabs.push(tab.spec);
        self
    }

    /// Adds multiple developer-defined preset tabs to the table's `"Lối tắt"` bar.
    #[must_use]
    pub fn tabs<I, U: 'static>(mut self, tabs: I) -> Self
    where
        I: IntoIterator<Item = TableTab<M, U>>,
    {
        self.tabs.extend(tabs.into_iter().map(|t| t.spec));
        self
    }

    /// Overrides the default active tab slug when the URL omits `?tab=` (defaults to the first declared tab).
    #[must_use]
    pub fn default_tab(mut self, slug: impl Into<String>) -> Self {
        self.default_tab = Some(slug.into());
        self
    }

    /// Enables user-saved personal and team-shared shortcuts on this table (`/_views/{resource}`, schema/v1 1.16).
    ///
    /// Requires `Panel::saved_views(..)` on the owning panel (checked at boot).
    #[must_use]
    pub fn saved_views(mut self) -> Self {
        self.saved_views = true;
        self
    }

    /// Enables the right-side quick-view drawer on the resource list page (`?preview=<key>`, schema/v1 1.20),
    /// reusing `R::infolist()`, `R::can_view(user, &record)`, and record actions.
    ///
    /// `Panel::check` verifies that `R::infolist()` is non-empty when enabled.
    /// Automatically stripped when a table is embedded in a `RelationManager` or `CustomPage` `PageTable`.
    #[must_use]
    pub fn quick_view(mut self) -> Self {
        self.quick_view = true;
        self
    }

    /// Searches the table with your own condition instead of folding every `.searchable()` column, so that a
    /// large table can use an index (`schema/v1` 1.22):
    ///
    /// ```ignore
    /// table.search_using(|query, text| {
    ///     query.filter(raw!("search_index @@ websearch_to_tsquery('simple', {text})"))
    /// })
    /// ```
    ///
    /// `query` already holds `R::query(user)`, the trash state and the open tab; the hook only adds a condition.
    /// `text` is trimmed, never empty, and at most 100 characters. The hook decides for every row set the
    /// table's search box narrows: rows, totals, column summaries and CSV exports. The search box shows without
    /// any `.searchable()` column, and `Panel::check` refuses a table that has both.
    /// `Resource::globally_searchable_columns` keeps its own search.
    #[must_use]
    pub fn search_using<F>(mut self, search: F) -> Self
    where
        F: Fn(Builder<M>, &str) -> Builder<M> + Send + Sync + 'static,
    {
        self.search = Some(ErasedTableSearch::new(move |query, text: &str| Ok(search(query, text))));
        self
    }

    /// [`search_using`](Self::search_using) for a search that may fail, such as one on an index that is still loading:
    ///
    /// ```ignore
    /// table.try_search_using(|query, text| {
    ///     let ids = index::find(text)
    ///         .ok_or_else(|| UserMessage::new("Đang chuẩn bị bộ tìm. Thử lại sau ít phút."))?;
    ///     Ok(query.filter(Product::id.is_in(ids)))
    /// })
    /// ```
    ///
    /// An error is never "no results": the list shows it with a button to try again, without a total or pages, and a CSV
    /// export stops with it. The user reads the text of a [`UserMessage`](crate::UserMessage). Any other error shows a
    /// general text, and its details go to the log.
    #[must_use]
    pub fn try_search_using<F>(mut self, search: F) -> Self
    where
        F: Fn(Builder<M>, &str) -> laravel::Result<Builder<M>> + Send + Sync + 'static,
    {
        self.search = Some(ErasedTableSearch::new(search));
        self
    }

    /// Text shown in the empty search box (`schema/v1` 1.22), 1 to 100 characters, such as
    /// "Tìm tên sản phẩm, mã". Default: the labels of the `.searchable()` columns.
    #[must_use]
    pub fn search_placeholder(mut self, text: impl Into<String>) -> Self {
        self.search_placeholder = Some(text.into());
        self
    }

    /// The table as schema v1.
    pub fn schema(&self) -> schema::Table {
        self.clone().into_spec().schema
    }

    pub(crate) fn into_spec(mut self) -> TableSpec {
        let header_schemas = self.header_actions.iter().map(|a| a.schema.clone()).collect();
        let reorderable = self.reorder.is_some();
        let mut empty_state = self.empty_state;
        if let (Some(state), Some(action)) = (&mut empty_state, &self.empty_action) {
            state.action = Some(action.clone());
        }
        let tab_sorts = self.tabs.iter_mut().filter_map(|tab| tab.schema.default_sort.as_mut());
        for sort in self.default_sort.iter_mut().chain(tab_sorts) {
            if let Some(rel_col) = self
                .columns
                .iter()
                .find(|c| c.relation.is_some() && c.schema.sortable && c.source == sort.column)
            {
                sort.column = rel_col.schema.name.clone();
            }
        }
        let explicit_advanced_names: Vec<String> = self
            .explicit_advanced_filters
            .iter()
            .map(|f| f.schema.name.clone())
            .collect();
        let advanced_filters = resolve_advanced_filters(
            self.auto_advanced_filters,
            &self.columns,
            &self.filters,
            &self.explicit_advanced_filters,
        );
        let tab_schemas: Vec<TableTabSpec> = self.tabs.iter().map(|t| t.schema.clone()).collect();
        let default_tab = if tab_schemas.is_empty() {
            self.default_tab
        } else {
            self.default_tab.or_else(|| tab_schemas.first().map(|t| t.slug.clone()))
        };
        let schema = schema::Table {
            columns: self.columns.iter().map(|c| c.schema.clone()).collect(),
            filters: self.filters.iter().map(|f| f.schema.clone()).collect(),
            actions: self.actions,
            bulk_actions: self.bulk_actions,
            header_actions: header_schemas,
            default_sort: self.default_sort,
            per_page: self.per_page,
            empty_state,
            soft_deletes: false,
            csv_export: None,
            csv_import: None,
            reorderable,
            advanced_filters: advanced_filters.iter().map(|f| f.schema.clone()).collect(),
            customizable: None,
            tabs: tab_schemas,
            default_tab,
            saved_views: None,
            quick_view: self.quick_view,
            searchable: self.search.is_some(),
            search_placeholder: self.search_placeholder,
        };
        let mut spec = TableSpec {
            schema,
            columns: self.columns,
            filters: self.filters,
            advanced_filters,
            explicit_advanced_names,
            custom_row_actions: self.custom_row_actions,
            custom_bulk_actions: self.custom_bulk_actions,
            header_actions: self.header_actions,
            default_sort_column: self.default_sort_column,
            nullable_sorts: self.nullable_sorts,
            empty_action: self.empty_action,
            csv_export: self.csv_export,
            csv_import: self.csv_import,
            reorder: self.reorder,
            before_reorder: self.before_reorder,
            customizable: self.customizable,
            default_density: self.default_density,
            default_hidden: self.default_hidden,
            locked_columns: self.locked_columns,
            tabs: self.tabs,
            saved_views: self.saved_views,
            search: self.search,
        };
        spec.schema.customizable = spec.build_customizable_spec(false);
        spec
    }
}

/// Sets the integer order column on a record to a 1-based position and saves it via the ORM.
pub(crate) trait OrderSetter<M>: Send + Sync {
    fn set_position<'a>(&'a self, record: &'a mut M, position: u16) -> BoxFuture<'a, laravel::Result<()>>;
}

struct TypedOrderColumn<M, T>(Column<M, T>);

impl<M: Model, T: OrderValue> OrderSetter<M> for TypedOrderColumn<M, T> {
    fn set_position<'a>(&'a self, record: &'a mut M, position: u16) -> BoxFuture<'a, laravel::Result<()>> {
        Box::pin(async move { UpdateBuilder::new(record).set(self.0, T::from_position(position)).await })
    }
}

/// Type-erased reorder column specification kept inside [`TableSpec`].
#[derive(Clone)]
pub(crate) struct ReorderSpec {
    pub(crate) column: &'static str,
    setter: Arc<dyn Any + Send + Sync>,
}

impl fmt::Debug for ReorderSpec {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ReorderSpec").field("column", &self.column).finish()
    }
}

impl ReorderSpec {
    fn new<M: Model, T: OrderValue>(column: Column<M, T>) -> Self {
        let setter: Arc<dyn OrderSetter<M>> = Arc::new(TypedOrderColumn(column));
        Self {
            column: column.name(),
            setter: Arc::new(setter),
        }
    }

    pub(crate) fn setter<M: 'static>(&self) -> Option<&Arc<dyn OrderSetter<M>>> {
        self.setter.downcast_ref::<Arc<dyn OrderSetter<M>>>()
    }
}

type TableSearchFn<M> = dyn Fn(Builder<M>, &str) -> laravel::Result<Builder<M>> + Send + Sync;

/// Type-erased `search_using` or `try_search_using` hook kept inside [`TableSpec`].
#[derive(Clone)]
pub(crate) struct ErasedTableSearch(Arc<dyn Any + Send + Sync>);

impl fmt::Debug for ErasedTableSearch {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("ErasedTableSearch")
    }
}

impl ErasedTableSearch {
    fn new<M: 'static>(
        search: impl Fn(Builder<M>, &str) -> laravel::Result<Builder<M>> + Send + Sync + 'static,
    ) -> Self {
        let search: Box<TableSearchFn<M>> = Box::new(search);
        Self(Arc::new(search))
    }

    /// `builder` narrowed to the rows matching `text`. An error, never unfiltered rows, when the hook is of
    /// another model.
    pub(crate) fn apply<M: 'static>(&self, builder: Builder<M>, text: &str) -> laravel::Result<Builder<M>> {
        let Some(search) = self.0.downcast_ref::<Box<TableSearchFn<M>>>() else {
            return Err(laravel::abort_with(
                500,
                "Tinoleaf search: `search_using` is of another model.",
            ));
        };
        search(builder, text).map_err(|error| crate::user_message::answer(error, "Tinoleaf table search"))
    }
}

/// Hook run before writing new row positions inside a reorder transaction.
pub(crate) trait BeforeReorderHook<M, U>: Send + Sync {
    fn run<'a>(&'a self, ctx: ActionContext<U>, records: &'a [M]) -> BoxFuture<'a, laravel::Result<()>>;
}

struct TypedBeforeReorder<M, U, F>(F, PhantomData<fn(ActionContext<U>, Vec<M>)>);

impl<M, U, F, Fut> BeforeReorderHook<M, U> for TypedBeforeReorder<M, U, F>
where
    M: Clone + Send + Sync + 'static,
    U: Send + Sync + 'static,
    F: Fn(ActionContext<U>, Vec<M>) -> Fut + Send + Sync + 'static,
    Fut: Future<Output = laravel::Result<()>> + Send + 'static,
{
    fn run<'a>(&'a self, ctx: ActionContext<U>, records: &'a [M]) -> BoxFuture<'a, laravel::Result<()>> {
        Box::pin((self.0)(ctx, records.to_vec()))
    }
}

/// Type-erased `before_reorder` hook kept inside [`TableSpec`] so `Table<M>` remains generic only over `M`.
#[derive(Clone)]
pub(crate) struct ErasedBeforeReorder {
    pub(crate) user_type: (TypeId, &'static str),
    inner: Arc<dyn Any + Send + Sync>,
}

impl fmt::Debug for ErasedBeforeReorder {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ErasedBeforeReorder")
            .field("user_type", &self.user_type.1)
            .finish()
    }
}

impl ErasedBeforeReorder {
    fn new<M, U, F, Fut>(hook: F) -> Self
    where
        M: Clone + Send + Sync + 'static,
        U: Send + Sync + 'static,
        F: Fn(ActionContext<U>, Vec<M>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<()>> + Send + 'static,
    {
        let erased: Arc<dyn BeforeReorderHook<M, U>> = Arc::new(TypedBeforeReorder(hook, PhantomData));
        Self {
            user_type: (TypeId::of::<U>(), std::any::type_name::<U>()),
            inner: Arc::new(erased),
        }
    }

    pub(crate) fn as_hook<M: 'static, U: 'static>(&self) -> Option<&Arc<dyn BeforeReorderHook<M, U>>> {
        self.inner.downcast_ref::<Arc<dyn BeforeReorderHook<M, U>>>()
    }
}

/// A table without its model type, as a panel keeps it: the schema plus what the server needs (row keys,
/// relationships, filters, custom action handlers, CSV export/import policies, reorder configuration).
#[derive(Clone, Debug)]
pub(crate) struct TableSpec {
    pub(crate) schema: schema::Table,
    pub(crate) columns: Vec<ColumnSpec>,
    pub(crate) filters: Vec<FilterSpec>,
    pub(crate) advanced_filters: Vec<AdvancedFilterSpec>,
    pub(crate) explicit_advanced_names: Vec<String>,
    pub(crate) custom_row_actions: Vec<ErasedTableAction>,
    pub(crate) custom_bulk_actions: Vec<ErasedTableAction>,
    pub(crate) header_actions: Vec<ErasedTableAction>,
    pub(crate) default_sort_column: Option<&'static str>,
    pub(crate) nullable_sorts: Vec<&'static str>,
    pub(crate) empty_action: Option<EmptyStateAction>,
    pub(crate) csv_export: Option<ErasedCsvExport>,
    pub(crate) csv_import: Option<ErasedCsvImport>,
    pub(crate) reorder: Option<ReorderSpec>,
    pub(crate) before_reorder: Option<ErasedBeforeReorder>,
    pub(crate) customizable: bool,
    pub(crate) default_density: TableDensity,
    pub(crate) default_hidden: Vec<String>,
    pub(crate) locked_columns: Vec<String>,
    pub(crate) tabs: Vec<TabSpec>,
    pub(crate) saved_views: bool,
    pub(crate) search: Option<ErasedTableSearch>,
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

    /// Whether the rows may be ordered by a `column` that holds NULL.
    pub(crate) fn sorts_nulls(&self, column: &str) -> bool {
        self.nullable_sorts.contains(&column)
            || self.columns.iter().any(|spec| spec.nullable && spec.source == column)
            || self
                .tabs
                .iter()
                .any(|tab| tab.default_sort_nullable && tab.default_sort_column == Some(column))
    }

    /// Locked column names for this table: explicit `.locked_columns(..)` if set, otherwise the first
    /// non-image declared column (or the first declared column when every column is an image).
    pub(crate) fn resolved_locked_columns(&self) -> Vec<String> {
        if !self.locked_columns.is_empty() {
            return self.locked_columns.clone();
        }
        self.columns
            .iter()
            .find(|c| !matches!(c.schema.kind, ColumnKind::Image { .. }))
            .or_else(|| self.columns.first())
            .map(|c| vec![c.schema.name.clone()])
            .unwrap_or_default()
    }

    /// Builds `TableCustomizableSpec` for `_schema` when `.customizable()` is enabled.
    pub(crate) fn build_customizable_spec(&self, persisted: bool) -> Option<TableCustomizableSpec> {
        if !self.customizable {
            return None;
        }
        Some(TableCustomizableSpec {
            persisted,
            locked_columns: self.resolved_locked_columns(),
            default_hidden_columns: self.default_hidden.clone(),
            default_density: Some(self.default_density),
        })
    }

    /// Declared column names in declaration order.
    pub(crate) fn declared_column_names(&self) -> Vec<String> {
        self.columns.iter().map(|c| c.schema.name.clone()).collect()
    }

    /// Strips `sortable`, `searchable`, `default_sort`, and `advanced_filters` entries on
    /// `belongs_to` relations whose target resource denies `can_view_any(user)`.
    pub(crate) fn gate_schema_for_user<U: Send + Sync + 'static>(
        &self,
        panel: &crate::panel::Panel<U>,
        user: &U,
        table: &mut schema::Table,
    ) {
        for (spec, col_schema) in self.columns.iter().zip(&mut table.columns) {
            if let Some(relation) = &spec.relation
                && !relation.target_can_view_any(panel, user)
            {
                col_schema.sortable = false;
                col_schema.searchable = false;
                let tab_sorts = table.tabs.iter_mut().map(|tab| &mut tab.default_sort);
                for default_sort in std::iter::once(&mut table.default_sort).chain(tab_sorts) {
                    default_sort.take_if(|sort| sort.column == col_schema.name || sort.column == spec.source);
                }
            }
        }
        if !self.advanced_filters.is_empty() {
            table.advanced_filters = self
                .advanced_filters
                .iter()
                .filter(|spec| {
                    spec.relation
                        .as_ref()
                        .is_none_or(|relation| relation.target_can_view_any(panel, user))
                })
                .map(|spec| spec.schema.clone())
                .collect();
        }
    }

    /// Enriches every `.editable()` column's schema with `required`, `min`, `max`, `step`, `max_length`,
    /// and static `options` derived from the matching field in `form`.
    pub(crate) fn resolve_editable_columns(&mut self, form: &FormSpec) {
        for (col_spec, col_schema) in self.columns.iter_mut().zip(&mut self.schema.columns) {
            if !col_spec.editable {
                continue;
            }
            let Some(field) = form.fields.iter().find(|f| f.schema.name == col_schema.name) else {
                continue;
            };
            let resolved = match (&col_schema.kind, &field.schema.kind) {
                (
                    ColumnKind::Text { .. },
                    FieldKind::Text { max_length, .. } | FieldKind::Textarea { max_length, .. },
                ) => Some(EditableCellSpec {
                    kind: EditableCellKind::Text,
                    required: field.schema.required,
                    min: None,
                    max: None,
                    step: None,
                    max_length: *max_length,
                    options: None,
                }),
                (ColumnKind::Number { .. }, FieldKind::Number { min, max, step, .. }) => Some(EditableCellSpec {
                    kind: EditableCellKind::Number,
                    required: field.schema.required,
                    min: min.clone(),
                    max: max.clone(),
                    step: step.clone(),
                    max_length: None,
                    options: None,
                }),
                (ColumnKind::Money { .. }, FieldKind::Money { min, max, .. }) => Some(EditableCellSpec {
                    kind: EditableCellKind::Money,
                    required: field.schema.required,
                    min: min.map(serde_json::Number::from),
                    max: max.map(serde_json::Number::from),
                    step: None,
                    max_length: None,
                    options: None,
                }),
                (ColumnKind::Toggle { .. }, FieldKind::Toggle) => Some(EditableCellSpec {
                    kind: EditableCellKind::Toggle,
                    required: field.schema.required,
                    min: None,
                    max: None,
                    step: None,
                    max_length: None,
                    options: None,
                }),
                (ColumnKind::Badge { .. }, FieldKind::Select { options, .. }) => {
                    let choices = col_spec.editable_options.clone().or_else(|| options.clone());
                    Some(EditableCellSpec {
                        kind: EditableCellKind::Select,
                        required: field.schema.required,
                        min: None,
                        max: None,
                        step: None,
                        max_length: None,
                        options: choices.filter(|opts| !opts.is_empty()),
                    })
                }
                (ColumnKind::Badge { .. }, FieldKind::Radio { options, .. }) => {
                    let choices = col_spec.editable_options.clone().unwrap_or_else(|| {
                        options
                            .iter()
                            .map(|opt| Choice {
                                value: opt.value.clone(),
                                label: opt.label.clone(),
                            })
                            .collect()
                    });
                    Some(EditableCellSpec {
                        kind: EditableCellKind::Select,
                        required: field.schema.required,
                        min: None,
                        max: None,
                        step: None,
                        max_length: None,
                        options: (!choices.is_empty()).then_some(choices),
                    })
                }
                _ => None,
            };
            if let Some(spec) = resolved {
                if let Some(slot) = col_spec.schema.editable_slot_mut() {
                    *slot = Some(spec.clone());
                }
                if let Some(slot) = col_schema.editable_slot_mut() {
                    *slot = Some(spec);
                }
            }
        }
    }

    /// Removes inline cell editing metadata when a resource table is inherited by a relation manager.
    pub(crate) fn strip_editable_columns(&mut self) {
        for col_spec in &mut self.columns {
            col_spec.editable = false;
            col_spec.editable_options = None;
            if let Some(slot) = col_spec.schema.editable_slot_mut() {
                *slot = None;
            }
        }
        for col_schema in &mut self.schema.columns {
            if let Some(slot) = col_schema.editable_slot_mut() {
                *slot = None;
            }
        }
    }

    /// Removes resource-list-only shortcuts metadata (`tabs`, `default_tab`, `saved_views`, `quick_view`) when a
    /// resource table is inherited by a relation manager.
    pub(crate) fn strip_shortcuts(&mut self) {
        self.tabs.clear();
        self.saved_views = false;
        self.schema.tabs.clear();
        self.schema.default_tab = None;
        self.schema.saved_views = None;
        self.schema.quick_view = false;
    }

    /// Strips `quick_view` from tables embedded in relation managers or custom page table blocks.
    pub(crate) fn strip_quick_view(&mut self) {
        self.schema.quick_view = false;
    }

    /// Builds `Table.saved_views` capability for `_schema` when both panel and table enable `saved_views`.
    pub(crate) fn build_saved_views_capability<U: Send + Sync + 'static>(
        &self,
        panel: &crate::panel::Panel<U>,
        user: &U,
    ) -> Option<SavedViewsCapability> {
        if !self.saved_views || !panel.has_saved_views() {
            return None;
        }
        Some(SavedViewsCapability {
            can_share: panel.can_share_views(user),
        })
    }
}

pub(crate) trait TabQueryHook<M, U>: Send + Sync {
    fn apply(&self, builder: Builder<M>, user: &U) -> Builder<M>;
}

type TabQuerySignature<M, U> = fn(Builder<M>, &U) -> Builder<M>;

struct TypedTabQuery<M, U, F>(F, PhantomData<TabQuerySignature<M, U>>);

impl<M, U, F> TabQueryHook<M, U> for TypedTabQuery<M, U, F>
where
    M: 'static,
    U: Send + Sync + 'static,
    F: Fn(Builder<M>, &U) -> Builder<M> + Send + Sync + 'static,
{
    fn apply(&self, builder: Builder<M>, user: &U) -> Builder<M> {
        (self.0)(builder, user)
    }
}

#[derive(Clone)]
pub(crate) struct ErasedTabQuery {
    pub(crate) user_type: (TypeId, &'static str),
    inner: Arc<dyn Any + Send + Sync>,
}

impl fmt::Debug for ErasedTabQuery {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ErasedTabQuery")
            .field("user_type", &self.user_type.1)
            .finish()
    }
}

impl ErasedTabQuery {
    fn new<M, U, F>(filter: F) -> Self
    where
        M: 'static,
        U: Send + Sync + 'static,
        F: Fn(Builder<M>, &U) -> Builder<M> + Send + Sync + 'static,
    {
        let erased: Arc<dyn TabQueryHook<M, U>> = Arc::new(TypedTabQuery(filter, PhantomData));
        Self {
            user_type: (TypeId::of::<U>(), std::any::type_name::<U>()),
            inner: Arc::new(erased),
        }
    }

    fn as_hook<M: 'static, U: 'static>(&self) -> Option<&Arc<dyn TabQueryHook<M, U>>> {
        self.inner.downcast_ref::<Arc<dyn TabQueryHook<M, U>>>()
    }
}

#[derive(Clone, Debug)]
pub(crate) struct TabSpec {
    pub(crate) schema: TableTabSpec,
    /// The model column of `schema.default_sort`, for the server's `order by`.
    pub(crate) default_sort_column: Option<&'static str>,
    /// Whether `default_sort_column` may be NULL.
    pub(crate) default_sort_nullable: bool,
    pub(crate) query: Option<ErasedTabQuery>,
}

impl TabSpec {
    pub(crate) fn apply<M: 'static, U: 'static>(&self, builder: Builder<M>, user: &U) -> Builder<M> {
        let Some(erased) = &self.query else {
            return builder;
        };
        match erased.as_hook::<M, U>() {
            Some(hook) => hook.apply(builder, user),
            None => builder,
        }
    }
}

/// Developer-defined preset filter tab in a table's `"Lối tắt"` bar (`schema/v1` 1.16).
///
/// ```ignore
/// Table::make()
///     .tab(TableTab::all("Tất cả").badge())
///     .tab(
///         TableTab::<Order, User>::make("pending", "Chờ xử lý")
///             .query(|q, _user| q.filter(Order::status.eq(OrderStatus::New)))
///             .badge()
///             .badge_color(Color::Warning),
///     )
/// ```
#[derive(Clone, Debug)]
pub struct TableTab<M, U = ()> {
    pub(crate) spec: TabSpec,
    marker: PhantomData<fn() -> (M, U)>,
}

impl<M: Model> TableTab<M, ()> {
    /// Declares the unfiltered `"all"` tab (`slug = "all"`, `is_all = true`), showing every live record
    /// within `R::query(user)`.
    #[must_use]
    pub fn all(label: impl Into<String>) -> Self {
        Self {
            spec: TabSpec {
                schema: TableTabSpec {
                    slug: "all".to_owned(),
                    label: label.into(),
                    icon: None,
                    badge: false,
                    badge_color: None,
                    is_all: true,
                    default_sort: None,
                },
                default_sort_column: None,
                default_sort_nullable: false,
                query: None,
            },
            marker: PhantomData,
        }
    }
}

impl<M: Model, U> TableTab<M, U> {
    /// Declares a named filter tab (`?tab=<slug>`). Combine with [`.query(..)`](Self::query) to narrow
    /// `R::query(user)` on the server.
    #[must_use]
    pub fn make(slug: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            spec: TabSpec {
                schema: TableTabSpec {
                    slug: slug.into(),
                    label: label.into(),
                    icon: None,
                    badge: false,
                    badge_color: None,
                    is_all: false,
                    default_sort: None,
                },
                default_sort_column: None,
                default_sort_nullable: false,
                query: None,
            },
            marker: PhantomData,
        }
    }

    /// Marks this tab as an unfiltered `"all"` tab (when using a custom slug other than `"all"`).
    #[must_use]
    pub fn as_all(mut self) -> Self {
        self.spec.schema.is_all = true;
        self
    }

    /// Optional two-tone icon shown before the tab label.
    #[must_use]
    pub fn icon(mut self, icon: Icon) -> Self {
        self.spec.schema.icon = Some(icon);
        self
    }

    /// Order of the rows while this tab is open and the user has not sorted by a column (`schema/v1` 1.22),
    /// instead of [`Table::default_sort`]. A column the user sorts by wins, and stays when they change tab.
    #[must_use]
    pub fn default_sort<T>(mut self, column: Column<M, T>, direction: SortDirection) -> Self {
        self.spec.schema.default_sort = Some(Sort {
            column: column.name().to_owned(),
            direction,
        });
        self.spec.default_sort_column = Some(column.name());
        self.spec.default_sort_nullable = is_nullable::<T>();
        self
    }

    /// Requests an asynchronous live record count badge from `GET {path}/_tab-counts/{resource}`.
    #[must_use]
    pub fn badge(mut self) -> Self {
        self.spec.schema.badge = true;
        self
    }

    /// Sets the semantic badge color (automatically enables the async count badge).
    #[must_use]
    pub fn badge_color(mut self, color: Color) -> Self {
        self.spec.schema.badge = true;
        self.spec.schema.badge_color = Some(color);
        self
    }
}

impl<M: Model, U: Send + Sync + 'static> TableTab<M, U> {
    /// Narrows `R::query(user)` when this tab is selected (`?tab=<slug>`) or counted in `/_tab-counts`.
    #[must_use]
    pub fn query<F>(mut self, filter: F) -> Self
    where
        F: Fn(Builder<M>, &U) -> Builder<M> + Send + Sync + 'static,
    {
        self.spec.query = Some(ErasedTabQuery::new::<M, U, F>(filter));
        self
    }
}
