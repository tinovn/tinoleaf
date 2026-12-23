//! Standalone custom pages (`kind = "custom"`, schema v1.14): compose widget groups, resource-backed
//! tables (`PageTable<R>`), and typed standalone forms (`PageForm<In, U>`) under panel and page policies.

use std::any::TypeId;
use std::collections::HashMap;
use std::fmt;
use std::future::Future;
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::db::Builder;
use laravel::http::Request;
use laravel::model::Model;
use laravel::validation::{InvalidInput, ValidatesRequest};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};

use crate::action::{
    ActionOutcome, ErasedHeaderAction, ErasedTableAction, NoInput, TableHeaderAction, validate_typed_input,
};
use crate::app_component::props_object;
use crate::field::Untyped;
use crate::form::{Form, FormSpec};
use crate::http::rows::{self, RowsQuery};
use crate::http::support::forbidden;
use crate::panel::Panel;
use crate::resource::{BoxFuture, Resource};
use crate::schema::{
    ActionResult, Color, CustomAction, CustomPageAppBlock, CustomPageBlock, CustomPageFormBlock, CustomPageTableBlock,
    CustomPageWidgetGroup, Icon, Locale, RowAction,
};
use crate::table::{Table, TableSpec};
use crate::validation_text::translate_invalid_input;
use crate::widget::DashboardWidget;

/// Execution context passed to [`PageForm::fill`] and [`PageForm::save`] callbacks.
#[derive(Clone, Debug)]
pub struct PageFormContext<U> {
    pub user: Arc<U>,
    pub locale: Locale,
    pub timezone: String,
}

type AccessFn<U> = Arc<dyn Fn(&U) -> bool + Send + Sync>;
type PropsFn<U> = Arc<dyn Fn(&U) -> Map<String, Value> + Send + Sync>;
type BadgeColorFn<U> = Arc<dyn Fn(&U) -> Option<Color> + Send + Sync>;
type BadgeFn<U> = Arc<dyn Fn(&U) -> BoxFuture<'static, laravel::Result<Option<u64>>> + Send + Sync>;

/// One block declared on a [`CustomPage`], in declaration order.
pub(crate) enum CustomPageBlockEntry<U> {
    Widgets {
        id: String,
        title: Option<String>,
        widgets: Vec<DashboardWidget<U>>,
    },
    Table(Arc<dyn ErasedPageTable<U>>),
    Form(Arc<dyn ErasedPageForm<U>>),
    App {
        id: String,
        component: String,
        props: PropsFn<U>,
    },
}

impl<U> Clone for CustomPageBlockEntry<U> {
    fn clone(&self) -> Self {
        match self {
            Self::Widgets { id, title, widgets } => Self::Widgets {
                id: id.clone(),
                title: title.clone(),
                widgets: widgets.clone(),
            },
            Self::Table(table) => Self::Table(Arc::clone(table)),
            Self::Form(form) => Self::Form(Arc::clone(form)),
            Self::App { id, component, props } => Self::App {
                id: id.clone(),
                component: component.clone(),
                props: Arc::clone(props),
            },
        }
    }
}

/// Standalone panel page (`GET {path}/_schema?page={slug}` → `PageKind::Custom`).
///
/// `can_access` is required and verified at boot by [`Panel::check`].
pub struct CustomPage<U> {
    pub(crate) slug: String,
    pub(crate) title: String,
    pub(crate) icon: Icon,
    pub(crate) description: Option<String>,
    pub(crate) hidden_in_navigation: bool,
    pub(crate) can_access: Option<AccessFn<U>>,
    pub(crate) navigation_badge: Option<BadgeFn<U>>,
    pub(crate) navigation_badge_color: Option<BadgeColorFn<U>>,
    pub(crate) header_actions: Vec<ErasedTableAction>,
    pub(crate) blocks: Vec<CustomPageBlockEntry<U>>,
    pub(crate) full: bool,
}

impl<U> Clone for CustomPage<U> {
    fn clone(&self) -> Self {
        Self {
            slug: self.slug.clone(),
            title: self.title.clone(),
            icon: self.icon,
            description: self.description.clone(),
            hidden_in_navigation: self.hidden_in_navigation,
            can_access: self.can_access.clone(),
            navigation_badge: self.navigation_badge.clone(),
            navigation_badge_color: self.navigation_badge_color.clone(),
            header_actions: self.header_actions.clone(),
            blocks: self.blocks.clone(),
            full: self.full,
        }
    }
}

impl<U> fmt::Debug for CustomPage<U> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("CustomPage")
            .field("slug", &self.slug)
            .field("title", &self.title)
            .finish()
    }
}

impl<U: Send + Sync + 'static> CustomPage<U> {
    /// Declares a custom page at `{path}/{slug}` with heading `title`.
    pub fn make(slug: impl Into<String>, title: impl Into<String>) -> Self {
        Self {
            slug: slug.into(),
            title: title.into(),
            icon: Icon::Doc,
            description: None,
            hidden_in_navigation: false,
            can_access: None,
            navigation_badge: None,
            navigation_badge_color: None,
            header_actions: Vec::new(),
            blocks: Vec::new(),
            full: false,
        }
    }

    /// Sidebar and cluster navigation icon. Default: [`Icon::Doc`].
    #[must_use]
    pub fn icon(mut self, icon: Icon) -> Self {
        self.icon = icon;
        self
    }

    /// Subtitle shown below the page heading.
    #[must_use]
    pub fn description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    /// Hides the page from sidebar/cluster menus while keeping its URL and endpoints active under `can_access`.
    #[must_use]
    pub fn hidden_in_navigation(mut self) -> Self {
        self.hidden_in_navigation = true;
        self
    }

    /// Policy deciding who may open this page or call any of its endpoints. Required at boot (`Panel::check`).
    #[must_use]
    pub fn can_access<F>(mut self, policy: F) -> Self
    where
        F: Fn(&U) -> bool + Send + Sync + 'static,
    {
        self.can_access = Some(Arc::new(policy));
        self
    }

    /// Dynamic count shown beside the menu item, evaluated on `_schema` requests when the page is visible.
    #[must_use]
    pub fn navigation_badge<F, Fut>(mut self, badge: F) -> Self
    where
        F: Fn(&U) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<Option<u64>>> + Send + 'static,
    {
        self.navigation_badge = Some(Arc::new(move |user| Box::pin(badge(user))));
        self
    }

    /// Color of the count, asked only when there is one above 0. The item of a cluster or `tabs(..)` takes the
    /// strongest color among its pages.
    #[must_use]
    pub fn navigation_badge_color<F>(mut self, color: F) -> Self
    where
        F: Fn(&U) -> Option<Color> + Send + Sync + 'static,
    {
        self.navigation_badge_color = Some(Arc::new(color));
        self
    }

    /// Adds a custom header action button executed via `POST {path}/_pages/{page}/_actions/{action}`.
    #[must_use]
    pub fn header_action(mut self, action: impl Into<TableHeaderAction>) -> Self {
        self.header_actions.push(action.into().action);
        self
    }

    /// Appends a group of widgets (`StatsWidget`, `TableWidget`, `ChartWidget`) loaded via `GET {path}/_widgets/{id}`.
    #[must_use]
    pub fn widgets<I, W>(mut self, id: impl Into<String>, widgets: I) -> Self
    where
        I: IntoIterator<Item = W>,
        W: Into<DashboardWidget<U>>,
    {
        self.blocks.push(CustomPageBlockEntry::Widgets {
            id: id.into(),
            title: None,
            widgets: widgets.into_iter().map(Into::into).collect(),
        });
        self
    }

    /// Appends a titled group of widgets.
    #[must_use]
    pub fn widgets_titled<I, W>(mut self, id: impl Into<String>, title: impl Into<String>, widgets: I) -> Self
    where
        I: IntoIterator<Item = W>,
        W: Into<DashboardWidget<U>>,
    {
        self.blocks.push(CustomPageBlockEntry::Widgets {
            id: id.into(),
            title: Some(title.into()),
            widgets: widgets.into_iter().map(Into::into).collect(),
        });
        self
    }

    /// Appends a resource-backed table block inheriting `R::can_view_any` and `R::query(user)`.
    #[must_use]
    pub fn table<R: Resource<User = U>>(mut self, block: PageTable<R>) -> Self {
        self.blocks.push(CustomPageBlockEntry::Table(block.into_erased()));
        self
    }

    /// Appends a standalone typed form block loaded and saved via `GET|PUT {path}/_pages/{page}/_forms/{block}`.
    #[must_use]
    pub fn form<In>(mut self, block: PageForm<In, U>) -> Self
    where
        In: Send + 'static,
    {
        self.blocks.push(CustomPageBlockEntry::Form(block.into_erased()));
        self
    }

    /// Appends a React component of the app, with props built for the current user:
    ///
    /// ```ignore
    /// CustomPage::make("inbox", "Hộp thư")
    ///     .can_access(SupportPolicy::reply)
    ///     .full()
    ///     .app("support.inbox", |user: &User| json!({ "view": "waiting", "agent": user.id }))
    /// ```
    ///
    /// The app registers the component under that name in `mount({ blocks })`; a name it did not register shows
    /// an "unsupported" box and the rest of the page works. The props reach the browser on each `_schema` request:
    /// give only what this user may see. They are a JSON object (`()` for none). The block's id is the component's
    /// name with `-` for `.`; [`app_block`](Self::app_block) takes another one.
    #[must_use]
    pub fn app<P: Serialize>(
        self,
        component: impl Into<String>,
        props: impl Fn(&U) -> P + Send + Sync + 'static,
    ) -> Self {
        let component = component.into();
        self.app_block(component.replace('.', "-"), component, props)
    }

    /// [`app`](Self::app) with a block id of its own, for a page that shows one component twice.
    #[must_use]
    pub fn app_block<P: Serialize>(
        mut self,
        id: impl Into<String>,
        component: impl Into<String>,
        props: impl Fn(&U) -> P + Send + Sync + 'static,
    ) -> Self {
        let component = component.into();
        self.blocks.push(CustomPageBlockEntry::App {
            id: id.into(),
            component: component.clone(),
            props: Arc::new(move |user| props_object(&component, props(user))),
        });
        self
    }

    /// Draws the page without its header and padding, over the whole height under the top bar: for an app
    /// component that is a screen of its own. The title still names the menu item and the browser tab; the
    /// description and header actions are not drawn.
    #[must_use]
    pub fn full(mut self) -> Self {
        self.full = true;
        self
    }

    pub(crate) fn allows(&self, user: &U) -> bool {
        self.can_access.as_ref().is_some_and(|policy| policy(user))
    }

    pub(crate) async fn badge(&self, user: &U) -> laravel::Result<Option<u64>> {
        match &self.navigation_badge {
            Some(f) => f(user).await,
            None => Ok(None),
        }
    }

    pub(crate) fn badge_color(&self, user: &U) -> Option<Color> {
        self.navigation_badge_color.as_ref().and_then(|color| color(user))
    }

    pub(crate) fn visible_header_actions(&self, user: &U) -> Vec<CustomAction> {
        self.header_actions
            .iter()
            .filter_map(|erased| erased.as_header::<U>())
            .filter(|action| action.can_run(user))
            .map(|action| action.schema().clone())
            .collect()
    }

    pub(crate) fn find_header_action(&self, name: &str) -> Option<Arc<dyn ErasedHeaderAction<U>>> {
        self.header_actions
            .iter()
            .filter_map(|erased| erased.as_header::<U>())
            .find(|action| action.name() == name)
            .cloned()
    }

    pub(crate) fn find_table(&self, id: &str) -> Option<&Arc<dyn ErasedPageTable<U>>> {
        self.blocks.iter().find_map(|block| match block {
            CustomPageBlockEntry::Table(t) if t.id() == id => Some(t),
            _ => None,
        })
    }

    pub(crate) fn find_table_by_key(&self, table_key: &str) -> Option<&Arc<dyn ErasedPageTable<U>>> {
        let rest = table_key.strip_prefix("page--")?;
        let block_id = rest.strip_prefix(self.slug.as_str())?.strip_prefix("--")?;
        self.find_table(block_id)
    }

    pub(crate) fn find_form(&self, id: &str) -> Option<&Arc<dyn ErasedPageForm<U>>> {
        self.blocks.iter().find_map(|block| match block {
            CustomPageBlockEntry::Form(f) if f.id() == id => Some(f),
            _ => None,
        })
    }

    pub(crate) fn find_widget(&self, id: &str) -> Option<&DashboardWidget<U>> {
        self.blocks.iter().find_map(|block| match block {
            CustomPageBlockEntry::Widgets { widgets, .. } => widgets.iter().find(|w| w.0.id() == id),
            _ => None,
        })
    }

    /// Builds `Page.blocks` filtered by `user`'s permissions: invisible widgets are stripped (empty groups
    /// omitted), table blocks without `R::can_view_any(user)` are omitted (with `belongs_to` sort/search gated
    /// per target resource access), and form blocks carry `can_save`.
    pub(crate) fn visible_blocks(&self, panel: &Panel<U>, user: &U) -> Vec<CustomPageBlock> {
        let mut out = Vec::new();
        for block in &self.blocks {
            match block {
                CustomPageBlockEntry::Widgets { id, title, widgets } => {
                    let visible: Vec<_> = widgets
                        .iter()
                        .filter(|w| w.0.visible(user))
                        .map(|w| w.0.schema())
                        .collect();
                    if !visible.is_empty() {
                        out.push(CustomPageBlock::Widgets(CustomPageWidgetGroup {
                            id: id.clone(),
                            title: title.clone(),
                            widgets: visible,
                        }));
                    }
                }
                CustomPageBlockEntry::Table(table) => {
                    if table.can_view_any(user) {
                        let spec = table.table_spec();
                        let mut table_schema = spec.schema.clone();
                        table_schema.quick_view = false;
                        spec.gate_schema_for_user(panel, user, &mut table_schema);
                        table_schema.customizable = spec.build_customizable_spec(panel.table_preferences);
                        out.push(CustomPageBlock::Table(CustomPageTableBlock {
                            id: table.id().to_owned(),
                            title: table.title().to_owned(),
                            description: table.description().map(str::to_owned),
                            resource: table.resource_slug().to_owned(),
                            table: table_schema,
                        }));
                    }
                }
                CustomPageBlockEntry::Form(form) => {
                    out.push(CustomPageBlock::Form(CustomPageFormBlock {
                        id: form.id().to_owned(),
                        title: form.title().to_owned(),
                        description: form.description().map(str::to_owned),
                        form: form.form_spec().schema.clone(),
                        submit_label: form.submit_label().map(str::to_owned),
                        can_save: form.can_save(user),
                    }));
                }
                CustomPageBlockEntry::App { id, component, props } => {
                    out.push(CustomPageBlock::App(CustomPageAppBlock {
                        id: id.clone(),
                        component: component.clone(),
                        props: props(user),
                    }));
                }
            }
        }
        out
    }
}

// ---------------------------------------------------------------------------
// PageTable<R>
// ---------------------------------------------------------------------------

type NarrowFn<R> = Arc<
    dyn Fn(Builder<<R as Resource>::Model>, &<R as Resource>::User) -> Builder<<R as Resource>::Model> + Send + Sync,
>;

/// Resource-backed table block embedded inside a [`CustomPage`].
///
/// Always queries through `R::query(user)` and `R::can_view_any(user)`, optionally narrowed further by
/// [`PageTable::narrow`].
pub struct PageTable<R: Resource> {
    id: String,
    title: String,
    description: Option<String>,
    narrow: Option<NarrowFn<R>>,
    table: TableSpec,
    resource: PhantomData<fn() -> R>,
}

impl<R: Resource> PageTable<R> {
    /// Declares an embedded table block for resource `R`.
    pub fn make(id: impl Into<String>, title: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            title: title.into(),
            description: None,
            narrow: None,
            table: Table::<R::Model>::new().into_spec(),
            resource: PhantomData,
        }
    }

    /// Optional description line displayed under the card heading.
    #[must_use]
    pub fn description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    /// Narrows `R::query(user)` with additional conditions (never widening `R::query(user)`).
    #[must_use]
    pub fn narrow<F>(mut self, narrow: F) -> Self
    where
        F: Fn(Builder<R::Model>, &R::User) -> Builder<R::Model> + Send + Sync + 'static,
    {
        self.narrow = Some(Arc::new(narrow));
        self
    }

    /// Configures the columns, filters, default sort, `per_page`, and read-only `view`/`edit` row links.
    #[must_use]
    pub fn table<F>(mut self, build: F) -> Self
    where
        F: FnOnce(Table<R::Model>) -> Table<R::Model>,
    {
        let mut spec = build(Table::new()).into_spec();
        spec.strip_quick_view();
        self.table = spec;
        self
    }

    fn into_erased(self) -> Arc<dyn ErasedPageTable<R::User>> {
        Arc::new(self)
    }
}

pub(crate) trait ErasedPageTable<U>: Send + Sync {
    fn id(&self) -> &str;
    fn title(&self) -> &str;
    fn description(&self) -> Option<&str>;
    fn resource_slug(&self) -> &'static str;
    fn resource_model(&self) -> (TypeId, &'static str);
    fn resource_is_user_model(&self) -> bool;
    fn table_spec(&self) -> &TableSpec;
    fn can_view_any(&self, user: &U) -> bool;
    fn rows<'a>(&'a self, panel: &'a Panel<U>, user: &'a U, query: RowsQuery) -> BoxFuture<'a, laravel::Result<Value>>;
}

impl<R: Resource> ErasedPageTable<R::User> for PageTable<R> {
    fn id(&self) -> &str {
        &self.id
    }

    fn title(&self) -> &str {
        &self.title
    }

    fn description(&self) -> Option<&str> {
        self.description.as_deref()
    }

    fn resource_slug(&self) -> &'static str {
        R::SLUG
    }

    fn resource_model(&self) -> (TypeId, &'static str) {
        (TypeId::of::<R::Model>(), <R::Model as Model>::META.name)
    }

    fn resource_is_user_model(&self) -> bool {
        TypeId::of::<R::Model>() == TypeId::of::<R::User>()
    }

    fn table_spec(&self) -> &TableSpec {
        &self.table
    }

    fn can_view_any(&self, user: &R::User) -> bool {
        R::can_view_any(user)
    }

    fn rows<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: &'a R::User,
        query: RowsQuery,
    ) -> BoxFuture<'a, laravel::Result<Value>> {
        Box::pin(async move {
            if !R::can_view_any(user) {
                return Err(forbidden());
            }
            if !self.table.schema.soft_deletes
                && !matches!(query.trashed.as_deref().unwrap_or_default(), "" | "without")
            {
                laravel::validation::invalid!(trashed => crate::i18n::Text::UnknownTrashed.get(panel.locale));
            }
            let mut builder = R::query(user);
            if let Some(narrow) = &self.narrow {
                builder = narrow(builder, user);
            }
            let builder = rows::filtered::<R>(panel, user, &query, &self.table, builder)?;
            let summary_builder = builder.clone();
            let page = builder
                .paginate(rows::page_size(query.per_page, self.table.schema.per_page))
                .await?;
            let summaries = if page.total() > 0 {
                rows::compute_summaries::<R>(&summary_builder, &self.table.columns, page.items().first()).await?
            } else {
                std::collections::BTreeMap::new()
            };
            let mut projected = rows::project::<R>(panel, user, &self.table.columns, page.items()).await?;
            rows::name_rows::<R>(panel, user, &self.table, page.items(), &mut projected).await?;
            let block_has_view = self.table.schema.actions.contains(&RowAction::View);
            for (row, model) in projected.iter_mut().zip(page.items()) {
                row.can.view = block_has_view && R::can_view(user, model);
            }
            let mut iter = projected.into_iter();
            let page = page.map(|_| iter.next().expect("one projected row per model"));
            let mut payload = serde_json::to_value(page)?;
            if !summaries.is_empty()
                && let Value::Object(ref mut obj) = payload
            {
                obj.insert("summaries".to_owned(), serde_json::to_value(summaries)?);
            }
            Ok(payload)
        })
    }
}

// ---------------------------------------------------------------------------
// PageForm<In, U>
// ---------------------------------------------------------------------------

type FillFn<U> = Arc<dyn Fn(PageFormContext<U>) -> BoxFuture<'static, laravel::Result<Value>> + Send + Sync>;
type SaveErasedFn<U> = Arc<
    dyn for<'a> Fn(
            &'a Panel<U>,
            PageFormContext<U>,
            &'a Request,
            &'a Map<String, Value>,
            &'a HashMap<String, String>,
            InvalidInput,
        ) -> BoxFuture<'a, laravel::Result<ActionResult>>
        + Send
        + Sync,
>;

/// Standalone typed form block embedded inside a [`CustomPage`].
///
/// If [`PageForm::save`] is set, [`PageForm::can_save`] is mandatory at boot (`Panel::check`).
pub struct PageForm<In = NoInput, U = ()> {
    id: String,
    title: String,
    description: Option<String>,
    submit_label: Option<String>,
    can_save: Option<AccessFn<U>>,
    form: FormSpec,
    fill: Option<FillFn<U>>,
    save: Option<SaveErasedFn<U>>,
    input: PhantomData<fn() -> In>,
}

impl<In, U: Send + Sync + 'static> PageForm<In, U> {
    /// Declares a standalone form block identified by `id` with heading `title`.
    pub fn make(id: impl Into<String>, title: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            title: title.into(),
            description: None,
            submit_label: None,
            can_save: None,
            form: Form::<Untyped>::new().into_spec(),
            fill: None,
            save: None,
            input: PhantomData,
        }
    }

    /// Optional subtitle shown under the form card heading.
    #[must_use]
    pub fn description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    /// Custom label for the form's submit button.
    #[must_use]
    pub fn submit_label(mut self, label: impl Into<String>) -> Self {
        self.submit_label = Some(label.into());
        self
    }

    /// Policy deciding who may submit `PUT {path}/_pages/{page}/_forms/{block}`.
    /// Mandatory when `.save(..)` is configured; checked before input validation (`403` beats `422`).
    #[must_use]
    pub fn can_save<F>(mut self, policy: F) -> Self
    where
        F: Fn(&U) -> bool + Send + Sync + 'static,
    {
        self.can_save = Some(Arc::new(policy));
        self
    }

    /// Declares the sections, tabs, and fields of this form block.
    #[must_use]
    pub fn form<F>(mut self, build: F) -> Self
    where
        F: FnOnce(Form<Untyped>) -> Form<Untyped>,
    {
        self.form = build(Form::new()).into_spec();
        self
    }

    /// Loads initial form field values for `GET {path}/_pages/{page}/_forms/{block}`.
    /// Undeclared keys and password input values are stripped before JSON serialization.
    #[must_use]
    pub fn fill<F, Fut>(mut self, loader: F) -> Self
    where
        F: Fn(PageFormContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<Value>> + Send + 'static,
    {
        self.fill = Some(Arc::new(move |ctx| Box::pin(loader(ctx))));
        self
    }

    fn into_erased(self) -> Arc<dyn ErasedPageForm<U>>
    where
        In: Send + 'static,
    {
        let labels: HashMap<String, String> = self
            .form
            .fields
            .iter()
            .map(|f| (f.schema.name.clone(), f.schema.label.clone()))
            .collect();
        Arc::new(CompiledPageForm {
            id: self.id,
            title: self.title,
            description: self.description,
            submit_label: self.submit_label,
            can_save: self.can_save,
            form: self.form,
            labels,
            fill: self.fill,
            save: self.save,
        })
    }
}

impl<In, U> PageForm<In, U>
where
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
    U: Send + Sync + 'static,
{
    /// Validates the submitted body into `In` and executes `handler`. Requires `.can_save(..)` at boot.
    #[must_use]
    pub fn save<F, Fut>(mut self, handler: F) -> Self
    where
        F: Fn(PageFormContext<U>, In) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<ActionOutcome>> + Send + 'static,
    {
        let handler = Arc::new(handler);
        self.save = Some(Arc::new(move |panel, ctx, request, body, labels, deferred| {
            let handler = Arc::clone(&handler);
            let locale = panel.locale;
            Box::pin(async move {
                let validated = crate::http::records::merge_validation_result_with_deferred(
                    validate_typed_input::<In>(Some(request), Some(body)).await,
                    deferred,
                    "",
                )
                .map_err(|err| match err.downcast_ref::<InvalidInput>() {
                    Some(invalid) if locale != Locale::En => {
                        translate_invalid_input(locale, labels, false, invalid).into()
                    }
                    _ => err,
                })?;
                let decoded = validated.downcast::<In>()?;
                let mut result = handler(ctx, decoded).await?.into_result();
                result.fill_form.clear();
                Ok(result)
            })
        }));
        self
    }
}

struct CompiledPageForm<U> {
    id: String,
    title: String,
    description: Option<String>,
    submit_label: Option<String>,
    can_save: Option<AccessFn<U>>,
    form: FormSpec,
    labels: HashMap<String, String>,
    fill: Option<FillFn<U>>,
    save: Option<SaveErasedFn<U>>,
}

pub(crate) trait ErasedPageForm<U>: Send + Sync {
    fn id(&self) -> &str;
    fn title(&self) -> &str;
    fn description(&self) -> Option<&str>;
    fn submit_label(&self) -> Option<&str>;
    fn form_spec(&self) -> &FormSpec;
    fn has_can_save(&self) -> bool;
    fn has_save(&self) -> bool;
    fn can_save(&self, user: &U) -> bool;
    fn fill(&self, ctx: PageFormContext<U>) -> BoxFuture<'static, laravel::Result<Value>>;
    fn validate_and_save<'a>(
        &'a self,
        panel: &'a Panel<U>,
        ctx: PageFormContext<U>,
        request: &'a Request,
        body: &'a Map<String, Value>,
        deferred: InvalidInput,
    ) -> BoxFuture<'a, laravel::Result<ActionResult>>;
}

impl<U: Send + Sync + 'static> ErasedPageForm<U> for CompiledPageForm<U> {
    fn id(&self) -> &str {
        &self.id
    }

    fn title(&self) -> &str {
        &self.title
    }

    fn description(&self) -> Option<&str> {
        self.description.as_deref()
    }

    fn submit_label(&self) -> Option<&str> {
        self.submit_label.as_deref()
    }

    fn form_spec(&self) -> &FormSpec {
        &self.form
    }

    fn has_can_save(&self) -> bool {
        self.can_save.is_some()
    }

    fn has_save(&self) -> bool {
        self.save.is_some()
    }

    fn can_save(&self, user: &U) -> bool {
        self.save.is_some() && self.can_save.as_ref().is_some_and(|policy| policy(user))
    }

    fn fill(&self, ctx: PageFormContext<U>) -> BoxFuture<'static, laravel::Result<Value>> {
        match &self.fill {
            Some(loader) => loader(ctx),
            None => Box::pin(async { Ok(Value::Object(Map::new())) }),
        }
    }

    fn validate_and_save<'a>(
        &'a self,
        panel: &'a Panel<U>,
        ctx: PageFormContext<U>,
        request: &'a Request,
        body: &'a Map<String, Value>,
        deferred: InvalidInput,
    ) -> BoxFuture<'a, laravel::Result<ActionResult>> {
        match &self.save {
            Some(save) => save(panel, ctx, request, body, &self.labels, deferred),
            None => Box::pin(async { Err(forbidden()) }),
        }
    }
}
