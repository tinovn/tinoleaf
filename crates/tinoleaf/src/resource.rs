use std::any::TypeId;
use std::future::Future;
use std::marker::PhantomData;
use std::pin::Pin;
use std::sync::Arc;

use std::collections::{HashMap, HashSet};

use laravel::db::Builder;
use laravel::http::{Request, Response};
use laravel::model::{Column, Model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use laravel::validation::ValidatesRequest;
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};

use crate::action::{ActionCheckInfo, ActionSlot, ResourceAction, checked_action_url};
use crate::app_relation::AppRelationCheckInfo;
use crate::column::Relation;
use crate::csv::ExportReport;
use crate::field::FieldSpec;
use crate::form::{Form, FormSpec};
use crate::http::record_title::record_titles;
use crate::http::relations::{self, RelationOp, RelationReply};
use crate::http::support::{fields_and_key, forbidden, parse_key};
use crate::http::{actions, cell_edit, csv, options, records, rows, saved_views, search, trash, uploads};
use crate::infolist::{Infolist, InfolistSpec, Projection, Reads, project};
use crate::list_kpis::ListKpis;
use crate::panel::Panel;
use crate::record_title::{RecordTitle, TitlePart};
use crate::relation_manager::{Managed, RelationCheckInfo, RelationManager};
use crate::schema::{
    ActionResult, AppSection, Choice, Color, CsvImportFailed, CustomAction, GlobalSearchHit, Icon, InfolistRecord,
    ListKpisData, ListKpisSpec, Locale, Record, RelationCan, RelationKind, RelationManager as RelationManagerSchema,
    ResourceMeta, RowCan, Saved, SavedViewState, TabCountsResponse, Table as SchemaTable,
};
use crate::table::{Table, TableSpec};
use crate::widget::DashboardWidget;

/// A model the panel lists, creates, edits and deletes.
///
/// Every permission is required and has no default: a resource that forgets one does not compile.
/// `make:tinoleaf-resource` writes them all returning `false`. The server checks them on every read and
/// write, before validating input; the interface only hides what they refuse.
pub trait Resource: Send + Sync + 'static {
    type Model: Model + Serialize;
    /// The panel's user type, as `Panel<U>`.
    type User: Send + Sync + 'static;
    /// Body of `POST _records/{resource}`, validated after `can_create`.
    type CreateInput: DeserializeOwned + ValidatesRequest + Send + 'static;
    /// Body of `PATCH _records/{resource}/{key}`, validated after `can_update`.
    type UpdateInput: DeserializeOwned + ValidatesRequest + Send + 'static;

    /// URL segment, such as `products`.
    const SLUG: &'static str;
    const ICON: Icon;
    /// Hides the resource from the sidebar navigation (and skips `navigation_badge`). Routes, pages,
    /// permissions, global search and relation targets stay active.
    const HIDDEN_IN_NAVIGATION: bool = false;
    /// Enables optimistic concurrency checks (`409 RecordConflictError`) on form saves, inline cell
    /// edits, single-record custom actions, and `has_many` relation edits targeting this resource.
    /// Default: `false` (off; upgrading from 0.3.0 changes nothing).
    const CONFLICT_CHECK: bool = false;
    /// Shows the "Save and add another" button on the create page when `can_create(user)` holds.
    /// Off by default so upgrading from 0.3.2 never changes save UI or JSON schema unexpectedly.
    const CREATE_ANOTHER: bool = false;
    /// Runs each write in one database transaction on the model's connection. Default: `true`.
    ///
    /// Set `false` when `create`, `update`, `delete` or an action handler sends its writes to another
    /// service: the transaction would hold a database connection for as long as the function waits for the
    /// network. No transaction is then open while a create, an update, an inline cell edit, a delete, a custom
    /// action or a trash action runs, on the resource's own pages and in a `has_many` relation manager of it.
    /// The checks and their order stay the same, but nothing is undone when a write stops half-way:
    /// - The write functions deal with that themselves, for example with an idempotency key.
    /// - A record that has left `query(user)` after the write still answers `403`, and stays changed.
    /// - A bulk delete or trash action that fails keeps what it did to the records before the failing one.
    /// - [`CONFLICT_CHECK`](Self::CONFLICT_CHECK) compares versions without locking the row, so two saves at
    ///   the same moment can both pass; the service has the last word.
    ///
    /// Tinoleaf still writes these to the database itself: `soft_delete_column`, the order column of a
    /// reorderable table, the join table of a `belongs_to_many` field or relation, and the foreign key of a
    /// `has_many` child. A CSV import keeps every row or none, which needs the transaction: `Panel::check`
    /// refuses `import_csv(..)` on a resource with `TRANSACTIONAL = false`.
    const TRANSACTIONAL: bool = true;

    /// Singular, such as `sản phẩm`.
    fn label() -> &'static str;
    /// Plural, such as `Sản phẩm`; menu and page title.
    fn plural_label() -> &'static str;

    fn table(table: Table<Self::Model>) -> Table<Self::Model>;
    fn form(form: Form<Self::Model>) -> Form<Self::Model>;

    /// Read-only detail layout for `{path}/{resource}/{key}`. Default: empty (no view page).
    fn infolist(infolist: Infolist<Self::Model>) -> Infolist<Self::Model> {
        infolist
    }

    /// String columns searched by panel-wide global search (`⌘K`). Default: empty (excluded from global search).
    fn globally_searchable_columns() -> &'static [Column<Self::Model, String>] {
        &[]
    }

    /// What names a record on its pages, in breadcrumbs, delete dialogs, row labels and global search. Default: the first
    /// table column a person can read — text, a date, a label, or the title of a related record — and never a UUID.
    fn record_title() -> RecordTitle<Self::Model> {
        RecordTitle::new()
    }

    /// Optional secondary line shown under the record title in global search results. Default: `None`.
    fn global_search_subtitle(record: &Self::Model) -> Option<String> {
        let _ = record;
        None
    }

    /// The records `user` may reach. Every endpoint loads records through it, so a record outside it
    /// answers 404 as if it did not exist. Without a restriction, return `Model::query()`; add `.with(..)`
    /// for the relationships the table shows.
    fn query(user: &Self::User) -> Builder<Self::Model>;

    fn can_view_any(user: &Self::User) -> bool;
    /// Opens one record (`_records` GET, the edit page). It does not hide the record from the list,
    /// table widgets, relationship titles or `_options`, which follow `can_view_any`: to hide records,
    /// filter them out in `query(user)`.
    fn can_view(user: &Self::User, record: &Self::Model) -> bool;
    fn can_create(user: &Self::User) -> bool;
    fn can_update(user: &Self::User, record: &Self::Model) -> bool;
    fn can_delete(user: &Self::User, record: &Self::Model) -> bool;

    /// Nullable deletion timestamp column (`deleted_at`) for soft deletes. Default: `None` (hard delete).
    fn soft_delete_column() -> Option<Column<Self::Model, Option<Timestamp>>> {
        None
    }

    /// Allows restoring one soft-deleted record from the trash. Default: `false` (deny by default).
    fn can_restore(user: &Self::User, record: &Self::Model) -> bool {
        let _ = (user, record);
        false
    }

    /// Allows permanently deleting one record. Default: `false` (deny by default).
    fn can_force_delete(user: &Self::User, record: &Self::Model) -> bool {
        let _ = (user, record);
        false
    }

    /// Saves a new record from validated input. Write through the model (`create!`, `save`) so its hooks,
    /// events and timestamps run.
    fn create(input: Self::CreateInput) -> impl Future<Output = laravel::Result<Self::Model>> + Send;
    fn update(
        record: Self::Model,
        input: Self::UpdateInput,
    ) -> impl Future<Output = laravel::Result<Self::Model>> + Send;
    fn delete(record: Self::Model) -> impl Future<Output = laravel::Result<()>> + Send;

    /// Custom actions shown in the header of the edit and view pages. Default: none.
    fn header_actions() -> Vec<ResourceAction<Self::Model, Self::User>> {
        Vec::new()
    }

    /// Count next to the menu item, such as new orders; read on each page load. Default: none.
    fn navigation_badge(user: &Self::User) -> impl Future<Output = laravel::Result<Option<u64>>> + Send {
        let _ = user;
        async { Ok(None) }
    }

    /// Color of the menu count, asked only when there is one above 0. The item of a cluster or `tabs(..)` takes the
    /// strongest color among its pages. Default: none, the usual color.
    fn navigation_badge_color(user: &Self::User) -> Option<Color> {
        let _ = user;
        None
    }

    /// Related-records managers (`has_many` / `belongs_to_many`) shown below the edit and view pages. Default: none.
    fn relations() -> Vec<RelationManager<Self::Model, Self::User>> {
        Vec::new()
    }

    /// Fixed business KPI strip and optional collapsed detail charts shown above the list table (`schema/v1` 1.20).
    /// Must query through `Self::query(ctx.user)` so tenant/branch scoping is always enforced. Default: `None`.
    fn list_kpis() -> Option<ListKpis<Self::User>> {
        None
    }
}

/// Everything `_schema` needs for a record's view or edit page, computed from the loaded parent record.
pub(crate) struct ViewableRecord {
    pub(crate) can: RowCan,
    pub(crate) title: String,
    pub(crate) actions: Vec<CustomAction>,
    pub(crate) relations: Vec<RelationManagerSchema>,
    /// On the view page only.
    pub(crate) app_sections: Vec<AppSection>,
}

/// A resource without its type parameters, so that one panel holds many.
pub(crate) trait ErasedResource<U>: Send + Sync {
    fn slug(&self) -> &'static str;
    fn icon(&self) -> Icon;
    fn hidden_in_navigation(&self) -> bool;
    #[allow(dead_code)]
    fn conflict_check(&self) -> bool;
    fn create_another(&self) -> bool;
    fn transactional(&self) -> bool;
    fn meta(&self) -> ResourceMeta;
    /// `TypeId` and name of the model, to find the resource of a relationship's model.
    fn model(&self) -> (TypeId, &'static str);
    /// Primary-key column name of the resource's model.
    fn key_column(&self) -> &'static str;
    /// `TypeId` and name of the user type, to check custom action closures match the panel's user.
    fn user_type(&self) -> (TypeId, &'static str);
    fn table(&self) -> TableSpec;
    fn form(&self) -> FormSpec;
    fn infolist(&self) -> InfolistSpec;
    /// Column names searched by panel-wide global search (`⌘K`). Empty when global search is disabled on this resource.
    fn globally_searchable_columns(&self) -> Vec<&'static str>;
    fn title_relations(&self) -> Vec<Relation>;
    /// Name of the soft-delete timestamp column when soft deletes are enabled on the resource.
    fn soft_delete_column(&self) -> Option<&'static str>;
    /// Metadata for every custom action declared on the table or edit/view page header, for `Panel::check`.
    fn action_checks(&self) -> Vec<ActionCheckInfo>;
    /// Dialog fields of custom action `name` on this resource, for translating `422` errors with field labels.
    fn action_fields(&self, name: &str) -> Option<Vec<FieldSpec>>;
    /// Metadata for every relation manager declared on the resource, for `Panel::check`.
    fn relation_checks(&self) -> Vec<RelationCheckInfo>;
    fn app_relation_checks(&self) -> Vec<AppRelationCheckInfo>;
    /// List-page header actions that `user` is allowed to run (`can_run(user)`).
    fn list_header_actions(&self, user: &U) -> Vec<CustomAction>;
    fn can_view_any(&self, user: &U) -> bool;
    fn can_create(&self, user: &U) -> bool;
    fn has_list_kpis(&self) -> bool;
    fn check_list_kpis(&self, table: &TableSpec, widget_ids: &mut HashSet<String>) -> Result<(), String>;
    fn list_kpis_spec(&self, user: &U, table: &SchemaTable) -> Option<ListKpisSpec>;
    fn find_list_kpi_chart(&self, id: &str) -> Option<DashboardWidget<U>>;
    fn list_kpis_data<'a>(&'a self, panel: &'a Panel<U>, user: Arc<U>) -> BoxFuture<'a, laravel::Result<ListKpisData>>;
    fn navigation_badge<'a>(&'a self, user: &'a U) -> BoxFuture<'a, laravel::Result<Option<u64>>>;
    fn navigation_badge_color(&self, user: &U) -> Option<Color>;
    fn tab_counts<'a>(&'a self, user: &'a U) -> BoxFuture<'a, laravel::Result<TabCountsResponse>>;
    fn validate_saved_view_state(
        &self,
        panel: &Panel<U>,
        user: &U,
        raw_state: &Value,
    ) -> laravel::Result<SavedViewState>;
    fn rows<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: &'a U,
        query: rows::RowsQuery,
    ) -> BoxFuture<'a, laravel::Result<Value>>;
    fn record<'a>(&'a self, panel: &'a Panel<U>, user: &'a U, key: &'a str) -> BoxFuture<'a, laravel::Result<Record>>;
    /// A record the user may view (or edit when `!on_view`, answering `403` if `!can_update`): its
    /// capabilities, title, allowed page header actions (with resolved link URLs), and visible
    /// relation manager schemas (with parent-computed empty-state actions and gated `belongs_to` columns).
    fn viewable<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: &'a U,
        key: &'a str,
        on_view: bool,
    ) -> BoxFuture<'a, laravel::Result<ViewableRecord>>;
    /// Subquery selecting `_tl_rel.<pk>` from `TargetResource::query(user)` (live rows only) where `title`
    /// matches `needle` accent-insensitively.
    fn scoped_search_ids(&self, user: &U, title: &'static str, needle: &str) -> laravel::Result<Option<Builder>>;
    /// Subquery selecting `_tl_rel.<pk>` from `TargetResource::query(user)` (live rows only).
    fn scoped_live_ids(&self, user: &U) -> Builder;
    /// Subquery selecting `_tl_rel.<pk>` from `TargetResource::query(user)` (live rows only) where
    /// `title` equals `value`.
    fn scoped_title_eq_ids(&self, user: &U, title: &'static str, value: &str) -> Builder;
    /// `_tl_key` and `_tl_title` of the live rows of `TargetResource::query(user)`, for a join that adds no row.
    /// `None` when that query joins other tables itself, because a record may then come more than once.
    fn scoped_titles(&self, user: &U, title: &'static str) -> laravel::Result<Option<Builder>>;
    /// Correlated scalar subquery selecting `_tl_rel.<title>` from `TargetResource::query(user)` (live rows only)
    /// where `_tl_rel.<pk> = outer_fk` (`LIMIT 1`).
    fn scoped_title_subquery(&self, user: &U, title: &'static str, outer_fk: laravel::db::Expr) -> Builder;
    /// A record the user may view, as the declared infolist entries; `404` when the resource has no infolist.
    fn infolist_record<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: &'a U,
        key: &'a str,
    ) -> BoxFuture<'a, laravel::Result<InfolistRecord>>;
    /// What the infolist of another resource reads from record `key` of this one. `None` alike when there is no such
    /// record and when `user` may not view it.
    fn related_record<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: &'a U,
        key: &'a str,
        reads: &'a Reads<'a>,
        today: Date,
    ) -> BoxFuture<'a, laravel::Result<Option<Projection>>>;
    /// `user_id` is the user's id as text, which staged uploads are checked against.
    fn store<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        user_id: &'a str,
        request: &'a mut Request,
    ) -> BoxFuture<'a, laravel::Result<Saved>>;
    fn update<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        user_id: &'a str,
        key: &'a str,
        request: &'a mut Request,
    ) -> BoxFuture<'a, laravel::Result<Saved>>;
    fn update_cell<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        key: &'a str,
        request: &'a mut Request,
    ) -> BoxFuture<'a, laravel::Result<Saved>>;
    /// Whether the user may update the record `key` (`404` when it is outside `query(user)`).
    fn can_update_key<'a>(&'a self, user: &'a U, key: &'a str) -> BoxFuture<'a, laravel::Result<bool>>;
    /// The paths that the `FileUpload` field `field` holds on a record the user may view.
    fn stored_files<'a>(
        &'a self,
        user: &'a U,
        key: &'a str,
        field: &'a str,
    ) -> BoxFuture<'a, laravel::Result<Vec<String>>>;
    fn destroy<'a>(&'a self, user: &'a U, key: &'a str) -> BoxFuture<'a, laravel::Result<()>>;
    fn reorder<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<()>>;
    fn bulk_delete<'a>(
        &'a self,
        user: &'a U,
        locale: Locale,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<ActionResult>>;
    /// `restore`, `bulk_restore`, `force_delete` or `bulk_force_delete`.
    fn trash_action<'a>(
        &'a self,
        user: &'a U,
        locale: Locale,
        name: &'a str,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<ActionResult>>;
    fn custom_action<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        name: &'a str,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<ActionResult>>;
    fn relation<'a>(
        &'a self,
        user: &'a U,
        name: &'a str,
        record: Option<&'a str>,
        action: Option<&'a str>,
    ) -> BoxFuture<'a, laravel::Result<Relation>>;
    fn server_options<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        field_path: &'a str,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<Response>>;
    fn titles<'a>(
        &'a self,
        user: &'a U,
        title: &'static str,
        keys: Vec<String>,
    ) -> BoxFuture<'a, laravel::Result<HashMap<String, Value>>>;
    fn choices<'a>(
        &'a self,
        user: &'a U,
        title: &'static str,
        q: &'a str,
    ) -> BoxFuture<'a, laravel::Result<Vec<Choice>>>;
    fn global_search<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: &'a U,
        q: &'a str,
    ) -> BoxFuture<'a, laravel::Result<Vec<GlobalSearchHit>>>;
    /// Runs one `_relations` request on the relation `name` of record `key`.
    fn run_relation<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        key: &'a str,
        name: &'a str,
        op: RelationOp<'a>,
    ) -> BoxFuture<'a, laravel::Result<RelationReply>>;
    /// `_relation-counts`: how many rows the relations `names` of record `key` have (all of them when empty).
    fn relation_counts<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        key: &'a str,
        names: &'a [&'a str],
    ) -> BoxFuture<'a, laravel::Result<TabCountsResponse>>;
    /// `_export`: the rows `query` matches, or the `ids` it selects, as a CSV file of at most `max_rows`, with
    /// what it holds.
    fn export_csv<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: &'a U,
        query: rows::RowsQuery,
        ids: Option<Vec<String>>,
        max_rows: u32,
        unmasked: bool,
    ) -> BoxFuture<'a, laravel::Result<(Vec<u8>, ExportReport)>>;
    /// `_import`: one record for each row (line number, cells by column), all or none.
    fn import_csv<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        request: &'a mut Request,
        rows: Vec<(u64, Map<String, Value>)>,
    ) -> BoxFuture<'a, laravel::Result<Result<u64, CsvImportFailed>>>;
}

pub(crate) type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Resolves the authorized record-level header actions of `R` for `(user, model)` with link URLs validated.
/// Shared by `ViewPage` (`GET /_schema?page={slug}/{key}`) and quick-view `InfolistRecord` (`GET /_infolist/{slug}/{key}`).
/// Of a record in the trash only the links: an action that runs takes only records outside it.
pub(crate) fn resolve_header_actions<R: Resource>(user: &R::User, model: &R::Model) -> Vec<CustomAction> {
    let trashed = trash::is_trashed::<R>(model);
    let header_actions = R::header_actions();
    let mut warned_action_urls: HashSet<&str> = HashSet::new();
    let mut actions = Vec::new();
    for action in &header_actions {
        if (trashed && !action.0.is_link()) || !action.0.can_run(user, model) {
            continue;
        }
        let mut schema = action.schema().clone();
        if action.0.is_link() {
            let Some(url) = checked_action_url(action.0.as_ref(), model, &mut warned_action_urls) else {
                continue;
            };
            schema.url = Some(url);
        }
        actions.push(schema);
    }
    actions
}

pub(crate) struct Erased<R>(PhantomData<fn() -> R>);

impl<R> Erased<R> {
    pub(crate) fn new() -> Self {
        Self(PhantomData)
    }
}

impl<R: Resource> ErasedResource<R::User> for Erased<R> {
    fn slug(&self) -> &'static str {
        R::SLUG
    }

    fn icon(&self) -> Icon {
        R::ICON
    }

    fn hidden_in_navigation(&self) -> bool {
        R::HIDDEN_IN_NAVIGATION
    }

    fn conflict_check(&self) -> bool {
        R::CONFLICT_CHECK
    }

    fn create_another(&self) -> bool {
        R::CREATE_ANOTHER
    }

    fn transactional(&self) -> bool {
        R::TRANSACTIONAL
    }

    fn meta(&self) -> ResourceMeta {
        ResourceMeta {
            slug: R::SLUG.to_owned(),
            label: R::plural_label().to_owned(),
            singular_label: R::label().to_owned(),
        }
    }

    fn model(&self) -> (TypeId, &'static str) {
        (TypeId::of::<R::Model>(), <R::Model as Model>::META.name)
    }

    fn key_column(&self) -> &'static str {
        <R::Model as Model>::META.key.name()
    }

    fn user_type(&self) -> (TypeId, &'static str) {
        (TypeId::of::<R::User>(), std::any::type_name::<R::User>())
    }

    fn table(&self) -> TableSpec {
        let mut spec = R::table(Table::new()).into_spec();
        spec.schema.soft_deletes = R::soft_delete_column().is_some();
        let form = R::form(Form::new()).into_spec();
        spec.resolve_editable_columns(&form);
        spec
    }

    fn form(&self) -> FormSpec {
        R::form(Form::new()).into_spec()
    }

    fn infolist(&self) -> InfolistSpec {
        R::infolist(Infolist::new()).into_spec()
    }

    fn globally_searchable_columns(&self) -> Vec<&'static str> {
        R::globally_searchable_columns()
            .iter()
            .map(|column| column.name())
            .collect()
    }

    fn soft_delete_column(&self) -> Option<&'static str> {
        R::soft_delete_column().map(|column| column.name())
    }

    fn action_checks(&self) -> Vec<ActionCheckInfo> {
        let table = R::table(Table::new()).into_spec();
        let mut checks = Vec::new();
        for action in &table.custom_row_actions {
            checks.push(action.check_info(ActionSlot::Row));
        }
        for action in &table.custom_bulk_actions {
            checks.push(action.check_info(ActionSlot::Bulk));
        }
        for action in &table.header_actions {
            checks.push(action.check_info(ActionSlot::ListHeader));
        }
        for action in R::header_actions() {
            checks.push(action.check_info());
        }
        checks
    }

    fn action_fields(&self, name: &str) -> Option<Vec<FieldSpec>> {
        crate::action::resource_action_fields::<R>(name)
    }

    fn relation_checks(&self) -> Vec<RelationCheckInfo> {
        R::relations()
            .iter()
            .filter_map(|relation| Some(relation.records()?.check_info()))
            .collect()
    }

    fn app_relation_checks(&self) -> Vec<AppRelationCheckInfo> {
        R::relations()
            .iter()
            .filter_map(|relation| Some(relation.as_app()?.check_info()))
            .collect()
    }

    fn list_header_actions(&self, user: &R::User) -> Vec<CustomAction> {
        let table = R::table(Table::new()).into_spec();
        table
            .header_actions
            .iter()
            .filter_map(|action| action.as_header::<R::User>())
            .filter(|action| action.can_run(user))
            .map(|action| action.schema().clone())
            .collect()
    }

    fn can_view_any(&self, user: &R::User) -> bool {
        R::can_view_any(user)
    }

    fn can_create(&self, user: &R::User) -> bool {
        R::can_create(user)
    }

    fn title_relations(&self) -> Vec<Relation> {
        R::record_title()
            .parts
            .iter()
            .filter_map(TitlePart::relation)
            .cloned()
            .collect()
    }

    fn has_list_kpis(&self) -> bool {
        R::list_kpis().is_some()
    }

    fn check_list_kpis(&self, table: &TableSpec, widget_ids: &mut HashSet<String>) -> Result<(), String> {
        match R::list_kpis() {
            Some(kpis) => kpis.check(R::SLUG, table, widget_ids),
            None => Ok(()),
        }
    }

    fn list_kpis_spec(&self, user: &R::User, table: &SchemaTable) -> Option<ListKpisSpec> {
        R::list_kpis().map(|kpis| kpis.schema_for_user(user, table))
    }

    fn find_list_kpi_chart(&self, id: &str) -> Option<DashboardWidget<R::User>> {
        R::list_kpis().and_then(|kpis| kpis.find_chart(id))
    }

    fn list_kpis_data<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
    ) -> BoxFuture<'a, laravel::Result<ListKpisData>> {
        Box::pin(async move {
            let kpis = R::list_kpis().ok_or_else(crate::http::support::not_found)?;
            Ok(kpis.load_data(panel, R::SLUG, user).await)
        })
    }

    fn navigation_badge<'a>(&'a self, user: &'a R::User) -> BoxFuture<'a, laravel::Result<Option<u64>>> {
        Box::pin(R::navigation_badge(user))
    }

    fn navigation_badge_color(&self, user: &R::User) -> Option<Color> {
        R::navigation_badge_color(user)
    }

    fn tab_counts<'a>(&'a self, user: &'a R::User) -> BoxFuture<'a, laravel::Result<TabCountsResponse>> {
        let table = R::table(Table::new()).into_spec();
        Box::pin(async move { saved_views::tab_counts_for::<R>(user, &table).await })
    }

    fn validate_saved_view_state(
        &self,
        panel: &Panel<R::User>,
        user: &R::User,
        raw_state: &Value,
    ) -> laravel::Result<SavedViewState> {
        saved_views::validate_state_for::<R>(panel, user, raw_state)
    }

    fn rows<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: &'a R::User,
        query: rows::RowsQuery,
    ) -> BoxFuture<'a, laravel::Result<Value>> {
        Box::pin(rows::rows::<R>(panel, user, query))
    }

    fn record<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: &'a R::User,
        key: &'a str,
    ) -> BoxFuture<'a, laravel::Result<Record>> {
        Box::pin(records::record::<R>(panel, user, key))
    }

    fn viewable<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: &'a R::User,
        key: &'a str,
        on_view: bool,
    ) -> BoxFuture<'a, laravel::Result<ViewableRecord>> {
        Box::pin(async move {
            let (model, can) = records::viewable::<R>(user, key).await?;
            // The edit page is for users who may change this record; the others open the view page.
            if !on_view && !can.update {
                return Err(forbidden());
            }
            let title = record_titles::<R>(panel, user, std::slice::from_ref(&model))
                .await?
                .remove(0);
            let actions = resolve_header_actions::<R>(user, &model);
            let mut relations = Vec::new();
            let mut app_sections = Vec::new();
            for relation in R::relations() {
                if !on_view && relation.hidden_on_edit() {
                    continue;
                }
                let relation = match &relation.0 {
                    Managed::Records(relation) => relation,
                    Managed::App(app) => {
                        if app.is_visible(&model, user) {
                            app_sections.push(app.schema(relations.len() + app_sections.len()));
                        }
                        continue;
                    }
                };
                if !relation.child_can_view_any(user) {
                    continue;
                }
                let writes = can.update && !can.trashed && (!on_view || relation.allow_on_view());
                let rel_can = match relation.kind() {
                    RelationKind::HasMany => RelationCan {
                        create: writes && relation.form_spec().is_some() && relation.child_can_create(user),
                        attach: false,
                        detach: false,
                    },
                    RelationKind::BelongsToMany => RelationCan {
                        create: false,
                        attach: writes,
                        detach: writes,
                    },
                };
                let mut rel_schema = relation.schema_for_parent(&model, rel_can);
                relation
                    .table_spec()
                    .gate_schema_for_user(panel, user, &mut rel_schema.table);
                relations.push(rel_schema);
            }
            Ok(ViewableRecord {
                can,
                title,
                actions,
                relations,
                app_sections,
            })
        })
    }

    fn scoped_search_ids(&self, user: &R::User, title: &'static str, needle: &str) -> laravel::Result<Option<Builder>> {
        let Some(cond) = crate::search::condition::<R::Model>(&[title], needle)? else {
            return Ok(None);
        };
        let live = trash::live::<R>(user).filter(cond).unordered();
        let key = <R::Model as Model>::META.key.name();
        let mut sub =
            laravel::db::table(laravel::db::sub(live, "_tl_rel")).select([laravel::db::col(format!("_tl_rel.{key}"))]);
        if let Some(conn) = <R::Model as Model>::META.connection {
            sub = sub.connection(conn);
        }
        Ok(Some(sub))
    }

    fn scoped_live_ids(&self, user: &R::User) -> Builder {
        let live = trash::live::<R>(user).unordered();
        let key = <R::Model as Model>::META.key.name();
        let mut sub =
            laravel::db::table(laravel::db::sub(live, "_tl_rel")).select([laravel::db::col(format!("_tl_rel.{key}"))]);
        if let Some(conn) = <R::Model as Model>::META.connection {
            sub = sub.connection(conn);
        }
        sub
    }

    fn scoped_title_eq_ids(&self, user: &R::User, title: &'static str, value: &str) -> Builder {
        let table = <R::Model as Model>::META.table;
        let cond = laravel::db::col(crate::search::qualified(table, title)).eq(value.to_owned());
        let live = trash::live::<R>(user).filter(cond).unordered();
        let key = <R::Model as Model>::META.key.name();
        let mut sub =
            laravel::db::table(laravel::db::sub(live, "_tl_rel")).select([laravel::db::col(format!("_tl_rel.{key}"))]);
        if let Some(conn) = <R::Model as Model>::META.connection {
            sub = sub.connection(conn);
        }
        sub
    }

    fn scoped_titles(&self, user: &R::User, title: &'static str) -> laravel::Result<Option<Builder>> {
        let live = trash::live::<R>(user).unordered();
        let sql = live.to_sql()?.text().to_ascii_lowercase();
        if sql.contains(" join ") || sql.contains(" union ") {
            return Ok(None);
        }
        let key = <R::Model as Model>::META.key.name();
        let mut sub = laravel::db::table(laravel::db::sub(live, "_tl_rel")).select([
            laravel::db::col(format!("_tl_rel.{key}")).alias("_tl_key"),
            laravel::db::col(format!("_tl_rel.{title}")).alias("_tl_title"),
        ]);
        if let Some(conn) = <R::Model as Model>::META.connection {
            sub = sub.connection(conn);
        }
        Ok(Some(sub))
    }

    fn scoped_title_subquery(&self, user: &R::User, title: &'static str, outer_fk: laravel::db::Expr) -> Builder {
        let live = trash::live::<R>(user).unordered();
        let key = <R::Model as Model>::META.key.name();
        let mut sub = laravel::db::table(laravel::db::sub(live, "_tl_rel"))
            .select([laravel::db::col(format!("_tl_rel.{title}"))])
            .filter(laravel::db::col(format!("_tl_rel.{key}")).eq(outer_fk))
            .limit(1);
        if let Some(conn) = <R::Model as Model>::META.connection {
            sub = sub.connection(conn);
        }
        sub
    }

    fn infolist_record<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: &'a R::User,
        key: &'a str,
    ) -> BoxFuture<'a, laravel::Result<InfolistRecord>> {
        Box::pin(async move {
            // No infolist, no view page: answer like an unknown route, before touching the record.
            if self.infolist().is_empty() {
                return Err(laravel::abort_with(404, "Not Found"));
            }
            let (model, can) = records::viewable::<R>(user, key).await?;
            crate::infolist::project_record::<R>(panel, user, &model, can).await
        })
    }

    fn related_record<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: &'a R::User,
        key: &'a str,
        reads: &'a Reads<'a>,
        today: Date,
    ) -> BoxFuture<'a, laravel::Result<Option<Projection>>> {
        Box::pin(async move {
            if !R::can_view_any(user) {
                return Ok(None);
            }
            let Some(key) = parse_key::<<R::Model as Model>::Key>(key) else {
                return Ok(None);
            };
            let Some(model) = trash::live::<R>(user).find(key).await? else {
                return Ok(None);
            };
            if !R::can_view(user, &model) {
                return Ok(None);
            }
            let (fields, _) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
            project(panel, user, &model, &fields, reads, today).await.map(Some)
        })
    }

    fn store<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        user_id: &'a str,
        request: &'a mut Request,
    ) -> BoxFuture<'a, laravel::Result<Saved>> {
        Box::pin(records::store::<R>(panel, user, user_id, request))
    }

    fn update<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        user_id: &'a str,
        key: &'a str,
        request: &'a mut Request,
    ) -> BoxFuture<'a, laravel::Result<Saved>> {
        Box::pin(records::update::<R>(panel, user, user_id, key, request))
    }

    fn update_cell<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        key: &'a str,
        request: &'a mut Request,
    ) -> BoxFuture<'a, laravel::Result<Saved>> {
        Box::pin(cell_edit::update_cell::<R>(panel, user, key, request))
    }

    fn can_update_key<'a>(&'a self, user: &'a R::User, key: &'a str) -> BoxFuture<'a, laravel::Result<bool>> {
        Box::pin(async move {
            let model = records::find::<R>(user, key).await?;
            Ok(R::can_update(user, &model))
        })
    }

    fn stored_files<'a>(
        &'a self,
        user: &'a R::User,
        key: &'a str,
        field: &'a str,
    ) -> BoxFuture<'a, laravel::Result<Vec<String>>> {
        Box::pin(async move {
            let (model, _) = records::viewable::<R>(user, key).await?;
            let (fields, _) = fields_and_key(&model, <R::Model as Model>::META.key.name())?;
            Ok(uploads::stored_paths(fields.get(field)))
        })
    }

    fn destroy<'a>(&'a self, user: &'a R::User, key: &'a str) -> BoxFuture<'a, laravel::Result<()>> {
        Box::pin(records::destroy::<R>(user, key))
    }

    fn reorder<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<()>> {
        Box::pin(records::reorder_table::<R>(panel, user, request))
    }

    fn bulk_delete<'a>(
        &'a self,
        user: &'a R::User,
        locale: Locale,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<ActionResult>> {
        Box::pin(actions::bulk_delete::<R>(user, locale, request))
    }

    fn trash_action<'a>(
        &'a self,
        user: &'a R::User,
        locale: Locale,
        name: &'a str,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<ActionResult>> {
        Box::pin(trash::run::<R>(user, locale, name, request))
    }

    fn custom_action<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        name: &'a str,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<ActionResult>> {
        Box::pin(actions::custom::<R>(panel, user, name, request))
    }

    fn relation<'a>(
        &'a self,
        user: &'a R::User,
        name: &'a str,
        record: Option<&'a str>,
        action: Option<&'a str>,
    ) -> BoxFuture<'a, laravel::Result<Relation>> {
        Box::pin(options::relation::<R>(user, name, record, action))
    }

    fn server_options<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        field_path: &'a str,
        request: &'a Request,
    ) -> BoxFuture<'a, laravel::Result<Response>> {
        Box::pin(options::server_options_for::<R>(panel, user, field_path, request))
    }

    fn titles<'a>(
        &'a self,
        user: &'a R::User,
        title: &'static str,
        keys: Vec<String>,
    ) -> BoxFuture<'a, laravel::Result<HashMap<String, Value>>> {
        Box::pin(records::titles::<R>(user, title, keys))
    }

    fn choices<'a>(
        &'a self,
        user: &'a R::User,
        title: &'static str,
        q: &'a str,
    ) -> BoxFuture<'a, laravel::Result<Vec<Choice>>> {
        Box::pin(options::choices::<R>(user, title, q))
    }

    fn global_search<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: &'a R::User,
        q: &'a str,
    ) -> BoxFuture<'a, laravel::Result<Vec<GlobalSearchHit>>> {
        Box::pin(search::hits::<R>(panel, user, q))
    }

    fn run_relation<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        key: &'a str,
        name: &'a str,
        op: RelationOp<'a>,
    ) -> BoxFuture<'a, laravel::Result<RelationReply>> {
        Box::pin(relations::run::<R>(panel, user, key, name, op))
    }

    fn relation_counts<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        key: &'a str,
        names: &'a [&'a str],
    ) -> BoxFuture<'a, laravel::Result<TabCountsResponse>> {
        Box::pin(relations::counts::<R>(panel, user, key, names))
    }

    fn export_csv<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: &'a R::User,
        query: rows::RowsQuery,
        ids: Option<Vec<String>>,
        max_rows: u32,
        unmasked: bool,
    ) -> BoxFuture<'a, laravel::Result<(Vec<u8>, ExportReport)>> {
        Box::pin(csv::export_rows::<R>(panel, user, query, ids, max_rows, unmasked))
    }

    fn import_csv<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        request: &'a mut Request,
        rows: Vec<(u64, Map<String, Value>)>,
    ) -> BoxFuture<'a, laravel::Result<Result<u64, CsvImportFailed>>> {
        Box::pin(csv::import_rows::<R>(panel, user, request, rows))
    }
}
