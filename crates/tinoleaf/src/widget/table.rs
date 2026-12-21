use std::any::TypeId;
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::db::{Builder, col};
use laravel::model::Model;
use serde_json::Value;

use super::{DashboardWidget, ErasedWidget, ResolvedPeriod, WidgetBase, WidgetContext};
use crate::column::{ColumnSpec, TableColumn};
use crate::http::rows::project;
use crate::panel::Panel;
use crate::resource::{BoxFuture, Resource};
use crate::schema::{self, TableWidgetData, WidgetKind, WidgetSpan};
use crate::search::qualified;

type TableWidgetQuery<R> = Arc<
    dyn Fn(Builder<<R as Resource>::Model>, &<R as Resource>::User) -> Builder<<R as Resource>::Model> + Send + Sync,
>;

type TableWidgetContextQuery<R> = Arc<
    dyn Fn(Builder<<R as Resource>::Model>, &WidgetContext<<R as Resource>::User>) -> Builder<<R as Resource>::Model>
        + Send
        + Sync,
>;

/// The latest records of resource `R`, newest first, with a link to the full list:
///
/// ```ignore
/// TableWidget::<OrderResource>::latest("don-moi-nhat", 5)
///     .title("Đơn mới nhất")
///     .column(TextColumn::make(Order::code))
///     .column(MoneyColumn::make(Order::total))
/// ```
///
/// Rows come through `R::query(user)`, outside the trash; the widget shows only to users with
/// `R::can_view_any`.
pub struct TableWidget<R: Resource> {
    base: WidgetBase<R::User>,
    limit: u64,
    columns: Vec<ColumnSpec>,
    query: Option<TableWidgetQuery<R>>,
    query_with_context: Option<TableWidgetContextQuery<R>>,
    resource: PhantomData<fn() -> R>,
}

impl<R: Resource> TableWidget<R> {
    /// The `limit` newest records (by key), 1 to 100. `id` names the widget in `_widgets/{id}`.
    pub fn latest(id: &str, limit: u64) -> Self {
        Self {
            base: WidgetBase::new(id),
            limit,
            columns: Vec::new(),
            query: None,
            query_with_context: None,
            resource: PhantomData,
        }
    }

    /// Narrows the widget's rows after `R::query(user)` and the soft-delete live filter; never
    /// replaces them.
    #[must_use]
    pub fn query<F>(mut self, narrow: F) -> Self
    where
        F: Fn(Builder<R::Model>, &R::User) -> Builder<R::Model> + Send + Sync + 'static,
    {
        self.query = Some(Arc::new(narrow));
        self
    }

    /// Narrows the widget's rows with full [`WidgetContext`] (including `ctx.period()`) after
    /// `R::query(user)` and the soft-delete live filter; never replaces them.
    #[must_use]
    pub fn query_with_context<F>(mut self, narrow: F) -> Self
    where
        F: Fn(Builder<R::Model>, &WidgetContext<R::User>) -> Builder<R::Model> + Send + Sync + 'static,
    {
        self.query_with_context = Some(Arc::new(narrow));
        self
    }

    /// A column, as in the resource's table.
    #[must_use]
    pub fn column(mut self, column: impl Into<TableColumn<R::Model>>) -> Self {
        self.columns.push(column.into().spec);
        self
    }

    /// Heading shown above the widget.
    #[must_use]
    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.base.title = Some(title.into());
        self
    }

    /// Width on the dashboard: `full`, `main` (two thirds) or `side` (one third).
    #[must_use]
    pub fn span(mut self, span: WidgetSpan) -> Self {
        self.base.span = Some(span);
        self
    }

    /// Who may see the widget, besides the panel's `access` and the resource's `view_any`.
    #[must_use]
    pub fn can_view(mut self, can_view: fn(&R::User) -> bool) -> Self {
        self.base.can_view = Some(can_view);
        self
    }
}

impl<R: Resource> From<TableWidget<R>> for DashboardWidget<R::User> {
    fn from(widget: TableWidget<R>) -> Self {
        Self(Arc::new(widget))
    }
}

impl<R: Resource> ErasedWidget<R::User> for TableWidget<R> {
    fn id(&self) -> &str {
        &self.base.id
    }

    fn schema(&self) -> schema::Widget {
        self.base.schema(WidgetKind::Table {
            resource: R::SLUG.to_owned(),
            columns: self.columns.iter().map(|column| column.schema.clone()).collect(),
        })
    }

    fn visible(&self, user: &R::User) -> bool {
        self.base.allows(user) && R::can_view_any(user)
    }

    fn resource(&self) -> Option<(&'static str, TypeId)> {
        Some((R::SLUG, TypeId::of::<R::Model>()))
    }

    fn limit(&self) -> Option<u64> {
        Some(self.limit)
    }

    fn columns(&self) -> &[ColumnSpec] {
        &self.columns
    }

    fn data<'a>(&'a self, panel: &'a Panel<R::User>, user: Arc<R::User>) -> BoxFuture<'a, laravel::Result<Value>> {
        self.data_with_period(panel, user, None, None)
    }

    fn data_with_period<'a>(
        &'a self,
        panel: &'a Panel<R::User>,
        user: Arc<R::User>,
        _range: Option<&'a str>,
        period: Option<ResolvedPeriod>,
    ) -> BoxFuture<'a, laravel::Result<Value>> {
        Box::pin(async move {
            let meta = <R::Model as Model>::META;
            let key = col(qualified(meta.table, meta.key.name()));
            let mut query = crate::http::trash::live::<R>(&user);
            if let Some(narrow) = &self.query {
                query = (narrow)(query, &user);
            }
            if let Some(narrow_ctx) = &self.query_with_context {
                let ctx = WidgetContext::new(user.clone(), panel.timezone.clone()).with_period(period);
                query = (narrow_ctx)(query, &ctx);
            }
            let models = query.order_by(key.desc()).limit(self.limit).get().await?;
            let data = project::<R>(panel, &user, &self.columns, &models).await?;
            Ok(serde_json::to_value(TableWidgetData { data })?)
        })
    }
}
