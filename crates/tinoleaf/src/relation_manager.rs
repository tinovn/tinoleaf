//! Related-records managers (`has_many` and `belongs_to_many`) declared on a [`Resource`](crate::Resource)
//! and rendered below its edit and view pages.
//!
//! ```ignore
//! fn relations() -> Vec<RelationManager<Customer, User>> {
//!     vec![
//!         RelationManager::has_many::<OrderResource>("orders", Order::customer_id)
//!             .title("Đơn hàng của khách")
//!             .table(|t| {
//!                 t.column(TextColumn::make(Order::code).label("Mã đơn").mono().searchable())
//!                     .column(MoneyColumn::make(Order::total).label("Tổng").sortable())
//!                     .action(ViewAction)
//!                     .action(EditAction)
//!             })
//!             .form(|f| {
//!                 f.field(TextInput::make(Order::code).label("Mã đơn").mono().required())
//!                     .field(MoneyInput::make(Order::total).label("Tổng").required())
//!             })
//!             .into(),
//!     ]
//! }
//! ```
//!
//! The HTTP side (`_relations`, with `ChildResource::query(user)` narrowed to the parent) is in
//! `http/relations.rs`.

use std::any::{Any, TypeId};
use std::collections::HashSet;
use std::fmt;
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::db::{Condition, IntoExpr, col};
use laravel::model::{Column, IntoKeys, JoinItem, ManyToMany, Model, UpdateBuilder};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::app_relation::AppRelation;
use crate::form::{Form, FormSpec};
use crate::http::relations::{self, RelationOp, RelationReply};
use crate::http::support::{fields_and_key, not_found};
use crate::join::{JoinTable, join_table};
use crate::link_url::checked_optional_url;
use crate::panel::Panel;
use crate::resource::{BoxFuture, Resource};
use crate::schema::{
    self, EmptyStateAction, Icon, RelationCan, RelationCompact, RelationKind, ResourceMeta, RowAction,
};
use crate::search::qualified;
use crate::table::{Table, TableSpec};

/// Typed foreign-key column on `Child` pointing to the parent model's primary key.
///
/// Implemented for every `Column<Child, V>` so passing a column from another model fails
/// `cargo build`, while accepting both non-null and nullable (`Option<..>`) foreign keys
/// regardless of the parent's `Model::Key` type.
pub trait ForeignKeyColumn<Child: Model>: Copy + Send + Sync + 'static {
    /// Database column name without the table prefix (such as `"customer_id"`).
    fn column_name(self) -> &'static str;
    /// The column as the server uses it: narrowing children to one parent, and setting it on a child.
    #[doc(hidden)]
    fn erase(self) -> Arc<dyn ForeignKey<Child>>;
}

impl<Child: Model, V> ForeignKeyColumn<Child> for Column<Child, V>
where
    V: IntoExpr + Clone + Serialize + DeserializeOwned + Send + Sync + 'static,
{
    fn column_name(self) -> &'static str {
        self.name()
    }

    fn erase(self) -> Arc<dyn ForeignKey<Child>> {
        Arc::new(TypedForeignKey(self))
    }
}

/// A child's foreign key to its parent, without its value type.
#[doc(hidden)]
pub trait ForeignKey<Child>: Send + Sync {
    /// The column name, as a form sends it.
    fn name(&self) -> &'static str;
    /// The parent's key as the form value of the column; `None` when the key does not fit the column.
    fn input(&self, parent_key: &str) -> Option<Value>;
    /// Children of the parent whose key is `parent_key`; `None` when the key does not fit the column.
    fn condition(&self, parent_key: &str) -> Option<Condition>;
    /// Sets the column of `child` to `parent_key` and saves it.
    fn pin<'a>(&'a self, child: &'a mut Child, parent_key: &'a str) -> BoxFuture<'a, laravel::Result<()>>;
}

struct TypedForeignKey<Child, V>(Column<Child, V>);

impl<Child, V: DeserializeOwned> TypedForeignKey<Child, V> {
    /// The parent's key (text, as in schema v1) as a value of the column: `"12"` for an
    /// `Option<u64>` column is `Some(12)`.
    fn value(parent_key: &str) -> Option<V> {
        serde_json::from_value(Value::String(parent_key.to_owned()))
            .or_else(|_| serde_json::from_str(parent_key))
            .ok()
    }
}

impl<Child: Model, V> ForeignKey<Child> for TypedForeignKey<Child, V>
where
    V: IntoExpr + Clone + Serialize + DeserializeOwned + Send + Sync + 'static,
{
    fn name(&self) -> &'static str {
        self.0.name()
    }

    fn input(&self, parent_key: &str) -> Option<Value> {
        serde_json::to_value(Self::value(parent_key)?).ok()
    }

    fn condition(&self, parent_key: &str) -> Option<Condition> {
        let value = Self::value(parent_key)?;
        Some(col(qualified(Child::META.table, self.0.name())).eq(value))
    }

    fn pin<'a>(&'a self, child: &'a mut Child, parent_key: &'a str) -> BoxFuture<'a, laravel::Result<()>> {
        Box::pin(async move {
            let value = Self::value(parent_key).ok_or_else(not_found)?;
            UpdateBuilder::new(child).set(self.0, value).await
        })
    }
}

/// Typed display-title column on a related model `Child`, used by `belongs_to_many` attach-option search.
pub trait TitleColumn<Child: Model>: Copy + Send + Sync + 'static {
    /// Database column name without the table prefix (such as `"name"`).
    fn column_name(self) -> &'static str;
}

impl<Child: Model, V: 'static> TitleColumn<Child> for Column<Child, V> {
    fn column_name(self) -> &'static str {
        self.name()
    }
}

/// Boot-time metadata inspected by [`Panel::check`](crate::Panel::check).
#[derive(Clone, Debug)]
pub(crate) struct RelationCheckInfo {
    pub(crate) name: String,
    pub(crate) kind: RelationKind,
    pub(crate) title: String,
    pub(crate) child_slug: &'static str,
    pub(crate) child_model: (TypeId, &'static str),
    pub(crate) foreign_key: Option<&'static str>,
    pub(crate) table: TableSpec,
    pub(crate) form: Option<FormSpec>,
    pub(crate) hidden_on_edit: bool,
    pub(crate) allow_on_view: bool,
    pub(crate) compact: bool,
    pub(crate) preview: Option<u8>,
    pub(crate) empty_action_label: Option<String>,
}

type ParentUrlFn<M> = Arc<dyn Fn(&M) -> Option<String> + Send + Sync>;

/// The fields of a record and one of them as text ([`fields_and_key`]), kept from where the model is known to serialize.
type ReadFields<M> = fn(&M, &str) -> laravel::Result<(serde_json::Map<String, Value>, String)>;

/// Parent-aware empty-state action configured on a relation manager builder.
struct RelationEmptyAction<M> {
    label: String,
    url: ParentUrlFn<M>,
}

impl<M> Clone for RelationEmptyAction<M> {
    fn clone(&self) -> Self {
        Self {
            label: self.label.clone(),
            url: Arc::clone(&self.url),
        }
    }
}

/// Type-erased relation manager stored inside [`RelationManager<M, U>`].
///
/// The coordinator hooks `_schema` filtering and `/_relations/{resource}/{key}/{relation}/...`
/// handlers onto this trait.
#[allow(dead_code)] // Runtime permission and spec hooks are wired by the HTTP relation handlers.
pub(crate) trait ErasedRelationManager<M, U>: Send + Sync {
    fn name(&self) -> &str;
    fn kind(&self) -> RelationKind;
    fn title(&self) -> &str;
    fn icon(&self) -> Option<Icon>;
    fn allow_on_view(&self) -> bool;
    fn hidden_on_edit(&self) -> bool;
    fn child_slug(&self) -> &'static str;
    fn child_model(&self) -> (TypeId, &'static str);
    fn child_meta(&self) -> ResourceMeta;
    fn child_can_view_any(&self, user: &U) -> bool;
    fn child_can_create(&self, user: &U) -> bool;
    fn foreign_key(&self) -> Option<&'static str>;
    fn title_column(&self) -> Option<&'static str>;
    fn table_spec(&self) -> TableSpec;
    fn form_spec(&self) -> Option<FormSpec>;
    fn join_info(&self) -> Option<(TypeId, Arc<dyn JoinTable<M>>)>;
    fn schema(&self, can: RelationCan) -> schema::RelationManager;
    fn schema_for_parent(&self, parent: &M, can: RelationCan) -> schema::RelationManager;
    fn check_info(&self) -> RelationCheckInfo;
    /// Runs `op` on the children of `parent` (key `parent_key`), once `_relations` has checked the
    /// parent, the relation's kind and `view_any` of the child.
    fn run<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        parent: &'a M,
        parent_key: &'a str,
        op: RelationOp<'a>,
    ) -> BoxFuture<'a, laravel::Result<RelationReply>>;
}

/// A relation manager returned by [`Resource::relations`](crate::Resource::relations) for parent
/// model `M` and panel user `U`.
///
/// Build a `has_many` manager with [`RelationManager::has_many`], a `belongs_to_many` manager
/// with [`RelationManager::belongs_to_many`] or a React component of the app with [`RelationManager::app`], configure `.title(..)`, `.icon(..)`, `.table(..)`,
/// `.form(..)` or `.allow_on_view()`, then convert with `.into()` (same pattern as
/// [`ResourceAction`](crate::ResourceAction)).
pub struct RelationManager<M, U>(pub(crate) Managed<M, U>);

/// What stands among the relations of a record: related records, or a React component of the app.
pub(crate) enum Managed<M, U> {
    Records(Arc<dyn ErasedRelationManager<M, U>>),
    App(AppRelation<M, U>),
}

impl<M, U> Clone for RelationManager<M, U> {
    fn clone(&self) -> Self {
        Self(match &self.0 {
            Managed::Records(records) => Managed::Records(Arc::clone(records)),
            Managed::App(app) => Managed::App(app.clone()),
        })
    }
}

impl<M, U> fmt::Debug for RelationManager<M, U> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match &self.0 {
            Managed::Records(records) => f
                .debug_struct("RelationManager")
                .field("name", &records.name())
                .field("kind", &records.kind())
                .field("child", &records.child_slug())
                .finish(),
            Managed::App(app) => app.fmt(f),
        }
    }
}

impl<M: Model, U: Send + Sync + 'static> RelationManager<M, U> {
    /// Declares a `has_many` relation manager targeting `ChildResource`, linked by `foreign_key` on
    /// `ChildResource::Model`.
    ///
    /// By default the title is `ChildResource::plural_label()`, the icon is `ChildResource::ICON`,
    /// the table falls back to `ChildResource::table(..)`, and the modal form is omitted until
    /// `.form(..)` is configured.
    pub fn has_many<R: Resource<User = U>>(
        name: impl Into<String>,
        foreign_key: impl ForeignKeyColumn<R::Model>,
    ) -> HasManyRelation<M, R> {
        HasManyRelation {
            name: name.into(),
            foreign_key: foreign_key.column_name(),
            foreign: foreign_key.erase(),
            title: None,
            icon: None,
            table: None,
            form: None,
            allow_on_view: false,
            hidden_on_edit: false,
            compact: None,
            preview: None,
            parent_column: None,
            empty_action: None,
            markers: PhantomData,
        }
    }

    /// Records of `ChildResource` in the same group as the open one: those whose `child_column` holds the value the
    /// open record has in `parent_column`, such as the other orders of its customer:
    ///
    /// ```ignore
    /// RelationManager::siblings::<OrderResource>("same-customer", Order::customer_id, Order::customer_id)
    ///     .title("Đơn khác của khách")
    /// ```
    ///
    /// The open record is left out, an empty `parent_column` has no siblings, and the list is view only: its edit and
    /// delete actions are dropped. As with any relation, `ChildResource::can_view_any` and `query(user)` decide what
    /// the user sees.
    pub fn siblings<R: Resource<User = U>>(
        name: impl Into<String>,
        parent_column: impl ForeignKeyColumn<M>,
        child_column: impl ForeignKeyColumn<R::Model>,
    ) -> SiblingRelation<M, R>
    where
        M: Serialize,
    {
        let mut relation = Self::has_many::<R>(name, child_column);
        relation.parent_column = Some((parent_column.column_name(), fields_and_key::<M>));
        SiblingRelation(relation)
    }

    /// Declares a `belongs_to_many` relation manager targeting `ChildResource`, backed by a
    /// `#[belongs_to_many]` method `relation` on `M` (such as `Product::tags`) and searched by
    /// `title` (such as `Tag::name`).
    ///
    /// Pass `::<ChildResource, _>` so the join-row type parameter `J` is inferred from `relation`.
    pub fn belongs_to_many<R: Resource<User = U>, J: JoinItem<R::Model> + 'static>(
        name: impl Into<String>,
        relation: impl Fn(&M) -> ManyToMany<M, R::Model, J> + Copy + Send + Sync + 'static,
        title: impl TitleColumn<R::Model>,
    ) -> BelongsToManyRelation<M, R, J>
    where
        Vec<<R::Model as Model>::Key>: IntoKeys<R::Model, J::Values>,
    {
        let method_id = (&relation as &dyn Any).type_id();
        BelongsToManyRelation {
            name: name.into(),
            method_id,
            join: join_table(relation),
            title_column: title.column_name(),
            title: None,
            icon: None,
            table: None,
            allow_on_view: false,
            hidden_on_edit: false,
            compact: None,
            preview: None,
            empty_action: None,
            markers: PhantomData,
        }
    }

    /// A React component of the app as a section of its own on the view page, in its place among the relations: a tab
    /// with [`Infolist::relation_tabs`](crate::Infolist::relation_tabs), else a card with a heading below the record.
    /// The edit page leaves it out.
    ///
    /// ```ignore
    /// RelationManager::app("history", "records.history", |order: &Order, user: &User| json!({ "id": order.id }))
    ///     .title("Lịch sử")
    ///     .icon(Icon::Clock)
    ///     .visible(|_order, user| user.can_see_history())
    ///     .into()
    /// ```
    ///
    /// `component` and `props` follow the rules of [`AppEntry`](crate::AppEntry): the closure runs only for a record
    /// this user may view, and its props reach the browser. The code of a tab loads when it is first opened.
    pub fn app<P: Serialize>(
        name: impl Into<String>,
        component: impl Into<String>,
        props: impl Fn(&M, &U) -> P + Send + Sync + 'static,
    ) -> AppRelation<M, U> {
        AppRelation::new(name.into(), component.into(), props)
    }
}

impl<M, U> RelationManager<M, U> {
    /// The related records it manages; `None` for a component of the app.
    pub(crate) fn records(&self) -> Option<&dyn ErasedRelationManager<M, U>> {
        match &self.0 {
            Managed::Records(records) => Some(&**records),
            Managed::App(_) => None,
        }
    }

    /// The component of the app; `None` for related records.
    pub(crate) fn as_app(&self) -> Option<&AppRelation<M, U>> {
        match &self.0 {
            Managed::Records(_) => None,
            Managed::App(app) => Some(app),
        }
    }

    /// Slug identifying this relation manager under `/_relations/{resource}/{key}/{name}/...`.
    #[must_use]
    pub fn name(&self) -> &str {
        match &self.0 {
            Managed::Records(records) => records.name(),
            Managed::App(app) => &app.name,
        }
    }

    /// Relationship cardinality (`has_many` or `belongs_to_many`); `None` for a component of the app.
    #[must_use]
    pub fn kind(&self) -> Option<RelationKind> {
        self.records().map(ErasedRelationManager::kind)
    }

    /// Display heading of the relation card or tab.
    #[must_use]
    pub fn title(&self) -> &str {
        match &self.0 {
            Managed::Records(records) => records.title(),
            Managed::App(app) => &app.title,
        }
    }

    /// Optional two-tone icon shown next to the relation title.
    #[must_use]
    pub fn icon(&self) -> Option<Icon> {
        match &self.0 {
            Managed::Records(records) => records.icon(),
            Managed::App(app) => app.icon_value(),
        }
    }

    /// Whether write buttons (`create`, `attach`, `detach`) stay enabled on the read-only view page.
    #[must_use]
    pub fn allow_on_view(&self) -> bool {
        self.records().is_some_and(ErasedRelationManager::allow_on_view)
    }

    /// Whether this relation manager is omitted from the parent resource's edit page.
    #[must_use]
    pub fn hidden_on_edit(&self) -> bool {
        self.records().is_none_or(ErasedRelationManager::hidden_on_edit)
    }

    /// Builds the schema v1 `RelationManager` object with caller-computed permissions `can`; `None` for a component of
    /// the app.
    #[must_use]
    pub fn schema(&self, can: RelationCan) -> Option<schema::RelationManager> {
        self.records().map(|records| records.schema(can))
    }
}

/// Typed builder for a `has_many` relation manager returned by [`RelationManager::has_many`].
#[derive(Clone)]
pub struct HasManyRelation<M: Model, R: Resource> {
    name: String,
    foreign_key: &'static str,
    foreign: Arc<dyn ForeignKey<R::Model>>,
    title: Option<String>,
    icon: Option<Icon>,
    table: Option<TableSpec>,
    form: Option<FormSpec>,
    allow_on_view: bool,
    hidden_on_edit: bool,
    compact: Option<RelationCompact>,
    preview: Option<u8>,
    /// Set by [`RelationManager::siblings`]: the column of the parent whose value the children share.
    parent_column: Option<(&'static str, ReadFields<M>)>,
    empty_action: Option<RelationEmptyAction<M>>,
    markers: PhantomData<fn() -> (M, R)>,
}

impl<M: Model, R: Resource> fmt::Debug for HasManyRelation<M, R> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("HasManyRelation")
            .field("name", &self.name)
            .field("child", &R::SLUG)
            .field("foreign_key", &self.foreign_key)
            .field("allow_on_view", &self.allow_on_view)
            .field("hidden_on_edit", &self.hidden_on_edit)
            .finish_non_exhaustive()
    }
}

impl<M: Model, R: Resource> HasManyRelation<M, R> {
    /// Heading shown on the relation card or tab. Defaults to `R::plural_label()`.
    #[must_use]
    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.title = Some(title.into());
        self
    }

    /// Two-tone icon shown beside the heading. Defaults to `R::ICON`.
    #[must_use]
    pub fn icon(mut self, icon: Icon) -> Self {
        self.icon = Some(icon);
        self
    }

    /// Customizes the child table columns, actions, filters, sorting, and empty state.
    /// Defaults to `R::table(Table::new())`.
    #[must_use]
    pub fn table(mut self, build: impl FnOnce(Table<R::Model>) -> Table<R::Model>) -> Self {
        self.table = Some(build(Table::new()).into_spec());
        self
    }

    /// Declares the modal form used to create or edit child records inside this relation manager.
    /// Must not include the parent's foreign-key column (enforced by `Panel::check`).
    #[must_use]
    pub fn form(mut self, build: impl FnOnce(Form<R::Model>) -> Form<R::Model>) -> Self {
        self.form = Some(build(Form::new()).into_spec());
        self
    }

    /// Allows create/edit/delete mutations when rendered on the parent's read-only view page.
    /// By default view pages force relation managers to read-only.
    #[must_use]
    pub fn allow_on_view(mut self) -> Self {
        self.allow_on_view = true;
        self
    }

    /// Hides this relation manager on the parent resource's edit page so it appears only on the
    /// view page. Requires the parent resource to declare an `infolist` (enforced by `Panel::check`).
    #[must_use]
    pub fn hidden_on_edit(mut self) -> Self {
        self.hidden_on_edit = true;
        self
    }

    /// On the view page, a short list among the blocks of the record instead of a table: tile, name, a second line
    /// with the other columns, the first badge column at the end, and the count beside the title. The edit page keeps
    /// the table. View only, so not together with `.allow_on_view()`; needs an `infolist` (enforced by `Panel::check`).
    #[must_use]
    pub fn compact(mut self) -> Self {
        self.compact = Some(RelationCompact::Main);
        self
    }

    /// As [`compact`](Self::compact), in the narrow side column of the view page.
    #[must_use]
    pub fn compact_aside(mut self) -> Self {
        self.compact = Some(RelationCompact::Aside);
        self
    }

    /// The first `rows` rows (1 to 10) in the overview of the view page too, below its main column, with the count and
    /// a "View all" button that opens the tab. The relation stays a tab, so it needs
    /// [`Infolist::relation_tabs`](crate::Infolist::relation_tabs) and does not go with `.compact()`.
    #[must_use]
    pub fn preview(mut self, rows: u8) -> Self {
        self.preview = Some(rows);
        self
    }

    /// Primary link button shown below the empty-state description of this relation's table,
    /// with its URL computed from the parent record when building `Page.relations`.
    ///
    /// Overrides any static `Table::empty_action(..)` on the relation's table; returning `None`
    /// or an unsafe URL omits the button. Requires `.empty_state(..)` on the relation's table
    /// and a 1–60 character label (enforced by `Panel::check`).
    #[must_use]
    pub fn empty_action<F>(mut self, label: impl Into<String>, url: F) -> Self
    where
        F: Fn(&M) -> Option<String> + Send + Sync + 'static,
    {
        self.empty_action = Some(RelationEmptyAction {
            label: label.into(),
            url: Arc::new(url),
        });
        self
    }

    /// Builds the schema v1 `RelationManager` object with caller-computed permissions `can`.
    #[must_use]
    pub fn schema(&self, can: RelationCan) -> schema::RelationManager {
        self.schema_with_parent(None, can)
    }

    fn schema_with_parent(&self, parent: Option<&M>, can: RelationCan) -> schema::RelationManager {
        let mut table = self.resolved_table().schema;
        apply_relation_empty_action(&self.name, &mut table, self.empty_action.as_ref(), parent);
        build_schema::<R>(
            &self.name,
            RelationKind::HasMany,
            self.resolved_title(),
            self.resolved_icon(),
            can,
            table,
            self.form.as_ref().map(|form| form.schema.clone()),
            self.compact,
            self.preview,
        )
    }

    /// Converts this typed builder into a type-erased [`RelationManager`] for `Resource::relations`.
    #[must_use]
    pub fn into_manager(self) -> RelationManager<M, R::User> {
        RelationManager(Managed::Records(Arc::new(self)))
    }

    fn resolved_title(&self) -> &str {
        self.title.as_deref().unwrap_or_else(|| R::plural_label())
    }

    fn resolved_icon(&self) -> Option<Icon> {
        Some(self.icon.unwrap_or(R::ICON))
    }

    fn resolved_table(&self) -> TableSpec {
        let mut table = match &self.table {
            Some(custom) => custom.clone(),
            None => {
                let mut inherited = R::table(Table::new()).into_spec();
                inherited.strip_editable_columns();
                inherited.strip_shortcuts();
                inherited
            }
        };
        table.strip_quick_view();
        if self.parent_column.is_some() {
            table.strip_editable_columns();
            table.reorder = None;
            table.before_reorder = None;
            table.schema.reorderable = false;
            table
                .schema
                .actions
                .retain(|action| matches!(action, RowAction::View | RowAction::Custom(_)));
        }
        table
    }
}

impl<M: Model, R: Resource> From<HasManyRelation<M, R>> for RelationManager<M, R::User> {
    fn from(builder: HasManyRelation<M, R>) -> Self {
        builder.into_manager()
    }
}

impl<M: Model, R: Resource> ErasedRelationManager<M, R::User> for HasManyRelation<M, R> {
    fn name(&self) -> &str {
        &self.name
    }

    fn kind(&self) -> RelationKind {
        RelationKind::HasMany
    }

    fn title(&self) -> &str {
        self.resolved_title()
    }

    fn icon(&self) -> Option<Icon> {
        self.resolved_icon()
    }

    fn allow_on_view(&self) -> bool {
        self.allow_on_view
    }

    fn hidden_on_edit(&self) -> bool {
        self.hidden_on_edit
    }

    fn child_slug(&self) -> &'static str {
        R::SLUG
    }

    fn child_model(&self) -> (TypeId, &'static str) {
        (TypeId::of::<R::Model>(), <R::Model as Model>::META.name)
    }

    fn child_meta(&self) -> ResourceMeta {
        child_meta::<R>()
    }

    fn child_can_view_any(&self, user: &R::User) -> bool {
        R::can_view_any(user)
    }

    fn child_can_create(&self, user: &R::User) -> bool {
        R::can_create(user)
    }

    fn foreign_key(&self) -> Option<&'static str> {
        Some(self.foreign_key)
    }

    fn title_column(&self) -> Option<&'static str> {
        None
    }

    fn table_spec(&self) -> TableSpec {
        self.resolved_table()
    }

    fn form_spec(&self) -> Option<FormSpec> {
        self.form.clone()
    }

    fn join_info(&self) -> Option<(TypeId, Arc<dyn JoinTable<M>>)> {
        None
    }

    fn schema(&self, can: RelationCan) -> schema::RelationManager {
        HasManyRelation::schema(self, can)
    }

    fn schema_for_parent(&self, parent: &M, can: RelationCan) -> schema::RelationManager {
        self.schema_with_parent(Some(parent), can)
    }

    fn check_info(&self) -> RelationCheckInfo {
        RelationCheckInfo {
            name: self.name.clone(),
            kind: RelationKind::HasMany,
            title: self.resolved_title().to_owned(),
            child_slug: R::SLUG,
            child_model: self.child_model(),
            foreign_key: Some(self.foreign_key),
            table: self.resolved_table(),
            form: self.form.clone(),
            hidden_on_edit: self.hidden_on_edit,
            allow_on_view: self.allow_on_view,
            compact: self.compact.is_some(),
            preview: self.preview,
            empty_action_label: self.empty_action.as_ref().map(|action| action.label.clone()),
        }
    }

    fn run<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        parent: &'a M,
        parent_key: &'a str,
        op: RelationOp<'a>,
    ) -> BoxFuture<'a, laravel::Result<RelationReply>> {
        if let Some((column, read)) = self.parent_column {
            // The open record is one of the group only when both sides are of the same model.
            let open = (TypeId::of::<M>() == TypeId::of::<R::Model>()).then_some(parent_key);
            return Box::pin(async move {
                let (fields, group) = read(parent, column)?;
                let Some(value) = fields.get(column) else {
                    return Err(laravel::abort_with(
                        500,
                        format!(
                            "relation `{}`: the model does not serialize its column `{column}`",
                            self.name
                        ),
                    ));
                };
                // An empty column is no group.
                let group = (!value.is_null()).then_some(group);
                let table = self.resolved_table();
                relations::siblings::<R>(panel, user, group.as_deref(), &*self.foreign, table, open, op).await
            });
        }
        Box::pin(relations::has_many::<R>(
            panel,
            user,
            &*self.foreign,
            self.resolved_table(),
            self.form.as_ref(),
            parent_key,
            op,
        ))
    }
}

/// Typed builder for a view-only list of records in the same group, returned by [`RelationManager::siblings`].
#[derive(Clone, Debug)]
pub struct SiblingRelation<M: Model, R: Resource>(HasManyRelation<M, R>);

impl<M: Model, R: Resource> SiblingRelation<M, R> {
    /// Heading shown on the relation card or tab. Defaults to `R::plural_label()`.
    #[must_use]
    pub fn title(self, title: impl Into<String>) -> Self {
        Self(self.0.title(title))
    }

    /// Two-tone icon shown beside the heading. Defaults to `R::ICON`.
    #[must_use]
    pub fn icon(self, icon: Icon) -> Self {
        Self(self.0.icon(icon))
    }

    /// Customizes the columns, filters, sorting, and empty state. Defaults to `R::table(Table::new())`.
    #[must_use]
    pub fn table(self, build: impl FnOnce(Table<R::Model>) -> Table<R::Model>) -> Self {
        Self(self.0.table(build))
    }

    /// Hides the list on the edit page, as [`HasManyRelation::hidden_on_edit`].
    #[must_use]
    pub fn hidden_on_edit(self) -> Self {
        Self(self.0.hidden_on_edit())
    }

    /// A short list on the view page, as [`HasManyRelation::compact`].
    #[must_use]
    pub fn compact(self) -> Self {
        Self(self.0.compact())
    }

    /// A short list in the side column of the view page, as [`HasManyRelation::compact_aside`].
    #[must_use]
    pub fn compact_aside(self) -> Self {
        Self(self.0.compact_aside())
    }

    /// The first rows in the overview of the view page too, as [`HasManyRelation::preview`].
    #[must_use]
    pub fn preview(self, rows: u8) -> Self {
        Self(self.0.preview(rows))
    }
}

impl<M: Model, R: Resource> From<SiblingRelation<M, R>> for RelationManager<M, R::User> {
    fn from(builder: SiblingRelation<M, R>) -> Self {
        builder.0.into_manager()
    }
}

/// Typed builder for a `belongs_to_many` relation manager returned by [`RelationManager::belongs_to_many`].
pub struct BelongsToManyRelation<M: Model, R: Resource, J: 'static = ()> {
    name: String,
    method_id: TypeId,
    join: Arc<dyn JoinTable<M>>,
    title_column: &'static str,
    title: Option<String>,
    icon: Option<Icon>,
    table: Option<TableSpec>,
    allow_on_view: bool,
    hidden_on_edit: bool,
    compact: Option<RelationCompact>,
    preview: Option<u8>,
    empty_action: Option<RelationEmptyAction<M>>,
    markers: PhantomData<fn() -> (R, J)>,
}

impl<M: Model, R: Resource, J: 'static> Clone for BelongsToManyRelation<M, R, J> {
    fn clone(&self) -> Self {
        Self {
            name: self.name.clone(),
            method_id: self.method_id,
            join: self.join.clone(),
            title_column: self.title_column,
            title: self.title.clone(),
            icon: self.icon,
            table: self.table.clone(),
            allow_on_view: self.allow_on_view,
            hidden_on_edit: self.hidden_on_edit,
            compact: self.compact,
            preview: self.preview,
            empty_action: self.empty_action.clone(),
            markers: PhantomData,
        }
    }
}

impl<M: Model, R: Resource, J: 'static> fmt::Debug for BelongsToManyRelation<M, R, J> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("BelongsToManyRelation")
            .field("name", &self.name)
            .field("child", &R::SLUG)
            .field("title_column", &self.title_column)
            .field("allow_on_view", &self.allow_on_view)
            .field("hidden_on_edit", &self.hidden_on_edit)
            .finish_non_exhaustive()
    }
}

impl<M: Model, R: Resource, J: 'static> BelongsToManyRelation<M, R, J> {
    /// Heading shown on the relation card or tab. Defaults to `R::plural_label()`.
    #[must_use]
    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.title = Some(title.into());
        self
    }

    /// Two-tone icon shown beside the heading. Defaults to `R::ICON`.
    #[must_use]
    pub fn icon(mut self, icon: Icon) -> Self {
        self.icon = Some(icon);
        self
    }

    /// Customizes the child table columns, actions, filters, sorting, and empty state.
    /// Defaults to `R::table(Table::new())`.
    #[must_use]
    pub fn table(mut self, build: impl FnOnce(Table<R::Model>) -> Table<R::Model>) -> Self {
        self.table = Some(build(Table::new()).into_spec());
        self
    }

    /// Allows attach/detach mutations when rendered on the parent's read-only view page.
    /// By default view pages force relation managers to read-only.
    #[must_use]
    pub fn allow_on_view(mut self) -> Self {
        self.allow_on_view = true;
        self
    }

    /// Hides this relation manager on the parent resource's edit page so it appears only on the
    /// view page. Requires the parent resource to declare an `infolist` (enforced by `Panel::check`).
    #[must_use]
    pub fn hidden_on_edit(mut self) -> Self {
        self.hidden_on_edit = true;
        self
    }

    /// On the view page, a short list among the blocks of the record instead of a table: tile, name, a second line
    /// with the other columns, the first badge column at the end, and the count beside the title. The edit page keeps
    /// the table. View only, so not together with `.allow_on_view()`; needs an `infolist` (enforced by `Panel::check`).
    #[must_use]
    pub fn compact(mut self) -> Self {
        self.compact = Some(RelationCompact::Main);
        self
    }

    /// As [`compact`](Self::compact), in the narrow side column of the view page.
    #[must_use]
    pub fn compact_aside(mut self) -> Self {
        self.compact = Some(RelationCompact::Aside);
        self
    }

    /// The first `rows` rows (1 to 10) in the overview of the view page too, below its main column, with the count and
    /// a "View all" button that opens the tab. The relation stays a tab, so it needs
    /// [`Infolist::relation_tabs`](crate::Infolist::relation_tabs) and does not go with `.compact()`.
    #[must_use]
    pub fn preview(mut self, rows: u8) -> Self {
        self.preview = Some(rows);
        self
    }

    /// Primary link button shown below the empty-state description of this relation's table,
    /// with its URL computed from the parent record when building `Page.relations`.
    ///
    /// Overrides any static `Table::empty_action(..)` on the relation's table; returning `None`
    /// or an unsafe URL omits the button. Requires `.empty_state(..)` on the relation's table
    /// and a 1–60 character label (enforced by `Panel::check`).
    #[must_use]
    pub fn empty_action<F>(mut self, label: impl Into<String>, url: F) -> Self
    where
        F: Fn(&M) -> Option<String> + Send + Sync + 'static,
    {
        self.empty_action = Some(RelationEmptyAction {
            label: label.into(),
            url: Arc::new(url),
        });
        self
    }

    /// Builds the schema v1 `RelationManager` object with caller-computed permissions `can`.
    #[must_use]
    pub fn schema(&self, can: RelationCan) -> schema::RelationManager {
        self.schema_with_parent(None, can)
    }

    fn schema_with_parent(&self, parent: Option<&M>, can: RelationCan) -> schema::RelationManager {
        let mut table = self.resolved_table().schema;
        apply_relation_empty_action(&self.name, &mut table, self.empty_action.as_ref(), parent);
        build_schema::<R>(
            &self.name,
            RelationKind::BelongsToMany,
            self.resolved_title(),
            self.resolved_icon(),
            can,
            table,
            None,
            self.compact,
            self.preview,
        )
    }

    /// Converts this typed builder into a type-erased [`RelationManager`] for `Resource::relations`.
    #[must_use]
    pub fn into_manager(self) -> RelationManager<M, R::User> {
        RelationManager(Managed::Records(Arc::new(self)))
    }

    fn resolved_title(&self) -> &str {
        self.title.as_deref().unwrap_or_else(|| R::plural_label())
    }

    fn resolved_icon(&self) -> Option<Icon> {
        Some(self.icon.unwrap_or(R::ICON))
    }

    fn resolved_table(&self) -> TableSpec {
        let mut table = match &self.table {
            Some(custom) => custom.clone(),
            None => {
                let mut inherited = R::table(Table::new()).into_spec();
                inherited.strip_editable_columns();
                inherited.strip_shortcuts();
                inherited
            }
        };
        // Reordering is only defined on tables and `has_many` relations, never on `belongs_to_many`.
        table.reorder = None;
        table.before_reorder = None;
        table.schema.reorderable = false;
        table.strip_quick_view();
        table
    }
}

impl<M: Model, R: Resource, J: 'static> From<BelongsToManyRelation<M, R, J>> for RelationManager<M, R::User> {
    fn from(builder: BelongsToManyRelation<M, R, J>) -> Self {
        builder.into_manager()
    }
}

impl<M: Model, R: Resource, J: 'static> ErasedRelationManager<M, R::User> for BelongsToManyRelation<M, R, J> {
    fn name(&self) -> &str {
        &self.name
    }

    fn kind(&self) -> RelationKind {
        RelationKind::BelongsToMany
    }

    fn title(&self) -> &str {
        self.resolved_title()
    }

    fn icon(&self) -> Option<Icon> {
        self.resolved_icon()
    }

    fn allow_on_view(&self) -> bool {
        self.allow_on_view
    }

    fn hidden_on_edit(&self) -> bool {
        self.hidden_on_edit
    }

    fn child_slug(&self) -> &'static str {
        R::SLUG
    }

    fn child_model(&self) -> (TypeId, &'static str) {
        (TypeId::of::<R::Model>(), <R::Model as Model>::META.name)
    }

    fn child_meta(&self) -> ResourceMeta {
        child_meta::<R>()
    }

    fn child_can_view_any(&self, user: &R::User) -> bool {
        R::can_view_any(user)
    }

    fn child_can_create(&self, user: &R::User) -> bool {
        R::can_create(user)
    }

    fn foreign_key(&self) -> Option<&'static str> {
        None
    }

    fn title_column(&self) -> Option<&'static str> {
        Some(self.title_column)
    }

    fn table_spec(&self) -> TableSpec {
        self.resolved_table()
    }

    fn form_spec(&self) -> Option<FormSpec> {
        None
    }

    fn join_info(&self) -> Option<(TypeId, Arc<dyn JoinTable<M>>)> {
        Some((self.method_id, Arc::clone(&self.join)))
    }

    fn schema(&self, can: RelationCan) -> schema::RelationManager {
        BelongsToManyRelation::schema(self, can)
    }

    fn schema_for_parent(&self, parent: &M, can: RelationCan) -> schema::RelationManager {
        self.schema_with_parent(Some(parent), can)
    }

    fn check_info(&self) -> RelationCheckInfo {
        RelationCheckInfo {
            name: self.name.clone(),
            kind: RelationKind::BelongsToMany,
            title: self.resolved_title().to_owned(),
            child_slug: R::SLUG,
            child_model: self.child_model(),
            foreign_key: None,
            table: self.resolved_table(),
            form: None,
            hidden_on_edit: self.hidden_on_edit,
            allow_on_view: self.allow_on_view,
            compact: self.compact.is_some(),
            preview: self.preview,
            empty_action_label: self.empty_action.as_ref().map(|action| action.label.clone()),
        }
    }

    fn run<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        parent: &'a M,
        _parent_key: &'a str,
        op: RelationOp<'a>,
    ) -> BoxFuture<'a, laravel::Result<RelationReply>> {
        Box::pin(relations::belongs_to_many::<M, R>(
            panel,
            user,
            &*self.join,
            self.title_column,
            self.resolved_table(),
            parent,
            op,
        ))
    }
}

fn apply_relation_empty_action<M>(
    name: &str,
    table: &mut schema::Table,
    empty_action: Option<&RelationEmptyAction<M>>,
    parent: Option<&M>,
) {
    let Some(empty_action) = empty_action else {
        return;
    };
    let url = parent.and_then(|parent| {
        let mut warned = HashSet::new();
        checked_optional_url((empty_action.url)(parent), "relation_empty_action", name, &mut warned)
    });
    if let Some(empty_state) = &mut table.empty_state {
        empty_state.action = url.map(|url| EmptyStateAction {
            label: empty_action.label.clone(),
            url,
        });
    }
}

fn child_meta<R: Resource>() -> ResourceMeta {
    ResourceMeta {
        slug: R::SLUG.to_owned(),
        label: R::plural_label().to_owned(),
        singular_label: R::label().to_owned(),
    }
}

#[allow(clippy::too_many_arguments)]
fn build_schema<R: Resource>(
    name: &str,
    kind: RelationKind,
    title: &str,
    icon: Option<Icon>,
    can: RelationCan,
    table: schema::Table,
    form: Option<schema::Form>,
    compact: Option<RelationCompact>,
    preview: Option<u8>,
) -> schema::RelationManager {
    schema::RelationManager {
        name: name.to_owned(),
        kind,
        title: title.to_owned(),
        resource: child_meta::<R>(),
        icon,
        can,
        table,
        form,
        compact,
        preview,
    }
}
