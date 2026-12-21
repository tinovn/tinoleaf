//! Dashboard widgets: numbers (`StatsWidget`), latest records (`TableWidget`), and charts (`ChartWidget`).
//! Each loads its own data from `GET {path}/_widgets/{id}`, so one that fails leaves the others alone.

mod chart;
pub(crate) mod period;
mod stats;
mod table;

use std::any::TypeId;
use std::sync::Arc;

use serde_json::Value;

pub use chart::{ChartData, ChartSeries, ChartWidget};
pub use period::{DashboardPeriod, PeriodKind, PeriodQuery, ResolvedPeriod};
pub use stats::{Stat, StatValue, StatsWidget, WidgetContext};
pub use table::TableWidget;

use crate::column::ColumnSpec;
use crate::panel::Panel;
use crate::resource::BoxFuture;
use crate::schema::{self, WidgetSpan};

/// A widget of a panel for user type `U`, as [`Panel::widget`](crate::Panel::widget) takes it. Every
/// widget builder converts into it.
pub struct DashboardWidget<U>(pub(crate) Arc<dyn ErasedWidget<U>>);

impl<U> Clone for DashboardWidget<U> {
    fn clone(&self) -> Self {
        Self(self.0.clone())
    }
}

/// A widget without its concrete type, as a panel keeps it.
pub(crate) trait ErasedWidget<U>: Send + Sync {
    fn id(&self) -> &str;
    fn schema(&self) -> schema::Widget;
    /// The widget's `can_view` (default: everyone who may use the panel), and for a table widget the
    /// resource's `view_any`.
    fn visible(&self, user: &U) -> bool;
    /// The slug and model of the resource a table widget reads, which the panel must have.
    fn resource(&self) -> Option<(&'static str, TypeId)>;
    /// How many rows a table widget shows.
    fn limit(&self) -> Option<u64>;
    /// A table widget's columns, whose relationships the panel checks like a table's.
    fn columns(&self) -> &[ColumnSpec];
    /// Extra widget-specific checks run during `Panel::check`.
    fn check(&self) -> Result<(), String> {
        Ok(())
    }
    fn data<'a>(&'a self, panel: &'a Panel<U>, user: Arc<U>) -> BoxFuture<'a, laravel::Result<Value>>;
    /// Whether `?range=` may name `range`: only one of a chart's declared ranges. Default: none.
    fn accepts_range(&self, range: &str) -> bool {
        let _ = range;
        false
    }
    /// The data for an accepted `range` (a chart's); other widgets have no range.
    fn data_in_range<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        range: Option<&'a str>,
    ) -> BoxFuture<'a, laravel::Result<Value>> {
        let _ = range;
        self.data(panel, user)
    }
    /// The data for an accepted `range` and optional resolved dashboard `period`.
    fn data_with_period<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        range: Option<&'a str>,
        period: Option<ResolvedPeriod>,
    ) -> BoxFuture<'a, laravel::Result<Value>> {
        let _ = period;
        self.data_in_range(panel, user, range)
    }
}

/// What every widget has: id, title, width and who may see it.
#[derive(Clone)]
pub(crate) struct WidgetBase<U> {
    pub(crate) id: String,
    pub(crate) title: Option<String>,
    pub(crate) span: Option<WidgetSpan>,
    pub(crate) can_view: Option<fn(&U) -> bool>,
}

impl<U> WidgetBase<U> {
    fn new(id: &str) -> Self {
        Self {
            id: id.to_owned(),
            title: None,
            span: None,
            can_view: None,
        }
    }

    fn allows(&self, user: &U) -> bool {
        self.can_view.is_none_or(|can_view| can_view(user))
    }

    fn schema(&self, kind: schema::WidgetKind) -> schema::Widget {
        schema::Widget {
            id: self.id.clone(),
            title: self.title.clone(),
            span: self.span,
            kind,
        }
    }
}
