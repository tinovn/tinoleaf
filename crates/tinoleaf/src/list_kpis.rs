//! Fixed business KPI strip and optional collapsed detail charts above a resource's list table
//! (`schema/v1` 1.20): [`ListKpis`], [`ListKpi`], and [`ListKpiValue`].
//!
//! KPI figures are computed strictly through the resource's `query(user)` scope and loaded from
//! `GET {path}/_list-kpis/{resource}`, decoupled from pagination, sorting, search, and filters.
//! Per-tile failures and batch failures are isolated as `{"id": "...", "error": true}` inside a
//! `200 ListKpisData` response after reporting once via `laravel::report`.

use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::sync::Arc;

use serde_json::Number;

use crate::panel::Panel;
use crate::panel_check::valid_slug;
use crate::resource::BoxFuture;
use crate::schema::{self, Color, Icon, ListKpiItemData, ListKpiSpec, ListKpisData, ListKpisSpec, StatFormat};
use crate::table::TableSpec;
use crate::value::NumberLiteral;
use crate::widget::{ChartWidget, DashboardWidget, ErasedWidget, WidgetContext};

/// Maximum number of KPI tiles allowed in one resource's [`ListKpis`] strip.
pub const MAX_LIST_KPI_ITEMS: usize = 6;

/// Maximum number of collapsed detail [`ChartWidget`]s allowed in one resource's [`ListKpis`].
pub const MAX_LIST_KPI_CHARTS: usize = 2;

type TileFetch<U> = Arc<dyn Fn(WidgetContext<U>) -> BoxFuture<'static, laravel::Result<ListKpiValue>> + Send + Sync>;

type BatchResult = Vec<(&'static str, laravel::Result<ListKpiValue>)>;
type BatchFetch<U> = Arc<dyn Fn(WidgetContext<U>) -> BoxFuture<'static, laravel::Result<BatchResult>> + Send + Sync>;

/// Computed value returned for one KPI tile in a resource's list header strip.
#[derive(Clone, Debug)]
pub struct ListKpiValue {
    /// `None` marks a non-finite float (`NaN` / `±Infinity`), which isolates the tile to `error: true`.
    value: Option<Number>,
    note: Option<String>,
}

impl ListKpiValue {
    /// Creates a KPI value from an integer or finite `f64` (whole numbers serialize as JSON integers).
    /// Non-finite floats (`NaN`, `±Infinity`) do not panic; they isolate that tile to `error: true`.
    pub fn new(value: impl NumberLiteral) -> Self {
        Self {
            value: value.is_finite().then(|| value.to_json()),
            note: None,
        }
    }

    /// Optional short note displayed beside or below the number (e.g. `"Hôm nay: +12"`).
    /// Empty strings are omitted on the wire.
    #[must_use]
    pub fn note(mut self, note: impl Into<String>) -> Self {
        self.note = Some(note.into());
        self
    }
}

impl<T: NumberLiteral> From<T> for ListKpiValue {
    fn from(value: T) -> Self {
        Self::new(value)
    }
}

/// Static metadata and optional per-tile loader for one tile in [`ListKpis`] (`1..=6` tiles).
pub struct ListKpi<U> {
    id: &'static str,
    label: String,
    format: StatFormat,
    currency: Option<String>,
    decimals: Option<u8>,
    icon: Option<Icon>,
    color: Option<Color>,
    filter_tab: Option<&'static str>,
    fetch: Option<TileFetch<U>>,
}

impl<U: Send + Sync + 'static> ListKpi<U> {
    /// Declares a plain numeric KPI tile (count or quantity).
    pub fn number(id: &'static str, label: impl Into<String>) -> Self {
        Self {
            id,
            label: label.into(),
            format: StatFormat::Number,
            currency: None,
            decimals: None,
            icon: None,
            color: None,
            filter_tab: None,
            fetch: None,
        }
    }

    /// Declares a minor-unit money KPI tile with an ISO 4217 currency code (e.g. `"VND"`).
    pub fn money(id: &'static str, label: impl Into<String>, currency: &'static str) -> Self {
        Self {
            id,
            label: label.into(),
            format: StatFormat::Money,
            currency: Some(currency.to_owned()),
            decimals: None,
            icon: None,
            color: None,
            filter_tab: None,
            fetch: None,
        }
    }

    /// Declares a percentage KPI tile (`12.5` formats as `12,5%`).
    pub fn percent(id: &'static str, label: impl Into<String>) -> Self {
        Self {
            id,
            label: label.into(),
            format: StatFormat::Percent,
            currency: None,
            decimals: None,
            icon: None,
            color: None,
            filter_tab: None,
            fetch: None,
        }
    }

    /// Sets digits after the decimal point (`0..=6`).
    #[must_use]
    pub fn decimals(mut self, decimals: u8) -> Self {
        self.decimals = Some(decimals);
        self
    }

    /// Sets the two-tone icon displayed inside the KPI tile.
    #[must_use]
    pub fn icon(mut self, icon: Icon) -> Self {
        self.icon = Some(icon);
        self
    }

    /// Sets the semantic accent color of the KPI tile.
    #[must_use]
    pub fn color(mut self, color: Color) -> Self {
        self.color = Some(color);
        self
    }

    /// Clicking this KPI tile activates the preset `TableTab` with `tab_slug` on `R::table()`.
    /// Verified at startup by `Panel::check` to exist in `R::table().tabs` and not be `is_all`.
    #[must_use]
    pub fn filter_tab(mut self, tab_slug: &'static str) -> Self {
        self.filter_tab = Some(tab_slug);
        self
    }

    /// Optional per-tile async loader (isolated: if this closure errors, only this tile shows error state).
    #[must_use]
    pub fn load<F, Fut>(mut self, f: F) -> Self
    where
        F: Fn(WidgetContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<ListKpiValue>> + Send + 'static,
    {
        self.fetch = Some(Arc::new(move |ctx| Box::pin(f(ctx))));
        self
    }
}

/// Resource list header KPI strip (`1..=6` [`ListKpi`] tiles) plus optional collapsed detail charts (`0..=2`).
pub struct ListKpis<U> {
    items: Vec<ListKpi<U>>,
    batch: Option<BatchFetch<U>>,
    charts: Vec<Arc<ChartWidget<U>>>,
    charts_label: Option<String>,
}

impl<U: Send + Sync + 'static> Default for ListKpis<U> {
    fn default() -> Self {
        Self::new()
    }
}

impl<U: Send + Sync + 'static> ListKpis<U> {
    /// Creates an empty `ListKpis` builder. Add `1..=6` tiles via [`ListKpis::kpi`].
    #[must_use]
    pub fn new() -> Self {
        Self {
            items: Vec::new(),
            batch: None,
            charts: Vec::new(),
            charts_label: None,
        }
    }

    /// Appends one KPI tile definition (maximum 6 tiles; verified by `Panel::check`).
    #[must_use]
    pub fn kpi(mut self, item: ListKpi<U>) -> Self {
        self.items.push(item);
        self
    }

    /// Batch loader computing multiple (or all) KPI tiles in a single SQL aggregate query.
    /// Returns `(kpi_id, Result<ListKpiValue>)` pairs so individual tile errors stay isolated.
    /// If the batch itself returns `Err`, the error is reported once and every tile renders `error: true`.
    #[must_use]
    pub fn load_batch<F, Fut>(mut self, f: F) -> Self
    where
        F: Fn(WidgetContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<Vec<(&'static str, laravel::Result<ListKpiValue>)>>> + Send + 'static,
    {
        self.batch = Some(Arc::new(move |ctx| Box::pin(f(ctx))));
        self
    }

    /// Appends a detail [`ChartWidget`] rendered inside the closed-by-default collapsible panel (max 2 charts).
    /// `GET {path}/_widgets/{id}` automatically enforces `R::can_view_any(user) && chart.visible(user)`.
    #[must_use]
    pub fn chart(mut self, widget: ChartWidget<U>) -> Self {
        self.charts.push(Arc::new(widget));
        self
    }

    /// Custom label for the collapsible chart trigger. Default: localized "Xem biểu đồ chi tiết".
    #[must_use]
    pub fn charts_label(mut self, label: impl Into<String>) -> Self {
        self.charts_label = Some(label.into());
        self
    }

    /// Boot-time validation called by `Panel::check`.
    pub(crate) fn check(
        &self,
        resource_slug: &str,
        table: &TableSpec,
        widget_ids: &mut HashSet<String>,
    ) -> Result<(), String> {
        if self.items.is_empty() || self.items.len() > MAX_LIST_KPI_ITEMS {
            return Err(format!(
                "ListKpis on resource `{resource_slug}` must declare 1 to {MAX_LIST_KPI_ITEMS} KPI items."
            ));
        }
        let mut seen_ids = HashSet::with_capacity(self.items.len());
        for item in &self.items {
            if !valid_slug(item.id) {
                return Err(format!(
                    "ListKpis on resource `{resource_slug}`: KPI id `{}` must use lowercase letters, digits and `-`.",
                    item.id
                ));
            }
            if !seen_ids.insert(item.id) {
                return Err(format!(
                    "ListKpis on resource `{resource_slug}`: duplicate KPI id `{}`.",
                    item.id
                ));
            }
            if item.label.trim().is_empty() {
                return Err(format!(
                    "ListKpis on resource `{resource_slug}`: KPI `{}` needs a non-empty label.",
                    item.id
                ));
            }
            if item.format == StatFormat::Money {
                match item.currency.as_deref() {
                    Some(code) if is_iso_currency(code) => {}
                    Some(code) => {
                        return Err(format!(
                            "ListKpis on resource `{resource_slug}`: KPI `{}` currency `{code}` must be a 3-letter \
                             uppercase ISO 4217 code.",
                            item.id
                        ));
                    }
                    None => {
                        return Err(format!(
                            "ListKpis on resource `{resource_slug}`: money KPI `{}` needs a 3-letter uppercase ISO \
                             4217 currency code.",
                            item.id
                        ));
                    }
                }
            }
            if let Some(decimals) = item.decimals
                && decimals > 6
            {
                return Err(format!(
                    "ListKpis on resource `{resource_slug}`: KPI `{}` decimals({decimals}) must be 0 to 6.",
                    item.id
                ));
            }
            if item.fetch.is_none() && self.batch.is_none() {
                return Err(format!(
                    "ListKpis on resource `{resource_slug}`: KPI `{}` has no `.load(..)` handler and no \
                     `ListKpis::load_batch(..)` loader.",
                    item.id
                ));
            }
            if let Some(tab_slug) = item.filter_tab {
                let matching = table.tabs.iter().find(|tab| tab.schema.slug == tab_slug);
                match matching {
                    None => {
                        return Err(format!(
                            "ListKpis on resource `{resource_slug}`: KPI `{}` references filter_tab `{tab_slug}`, \
                             which is not declared on `{resource_slug}` table tabs.",
                            item.id
                        ));
                    }
                    Some(tab) if tab.schema.is_all => {
                        return Err(format!(
                            "ListKpis on resource `{resource_slug}`: KPI `{}` cannot use `is_all` tab `{tab_slug}` \
                             as filter_tab.",
                            item.id
                        ));
                    }
                    Some(_) => {}
                }
            }
        }
        if self.charts.len() > MAX_LIST_KPI_CHARTS {
            return Err(format!(
                "ListKpis on resource `{resource_slug}` has {} detail charts; at most {MAX_LIST_KPI_CHARTS}.",
                self.charts.len()
            ));
        }
        if let Some(label) = &self.charts_label
            && label.trim().is_empty()
        {
            return Err(format!(
                "ListKpis on resource `{resource_slug}`: charts_label cannot be empty."
            ));
        }
        for chart in &self.charts {
            let cid = chart.id();
            if !valid_slug(cid) {
                return Err(format!("widget id `{cid}` must use lowercase letters, digits and `-`."));
            }
            if !widget_ids.insert(cid.to_owned()) {
                return Err(format!("two widgets use the id `{cid}`."));
            }
            chart.check_config()?;
        }
        Ok(())
    }

    /// Builds `Page.list_kpis` filtered for `user` and the user-visible `table.tabs`.
    pub(crate) fn schema_for_user(&self, user: &U, table: &schema::Table) -> ListKpisSpec {
        let items = self
            .items
            .iter()
            .map(|item| {
                let filter_tab = item.filter_tab.and_then(|slug| {
                    table
                        .tabs
                        .iter()
                        .any(|tab| tab.slug == slug && !tab.is_all)
                        .then(|| slug.to_owned())
                });
                ListKpiSpec {
                    id: item.id.to_owned(),
                    label: item.label.clone(),
                    format: item.format,
                    currency: item.currency.clone(),
                    decimals: item.decimals,
                    icon: item.icon,
                    color: item.color,
                    filter_tab,
                }
            })
            .collect();
        let charts: Vec<schema::Widget> = self
            .charts
            .iter()
            .filter(|chart| chart.visible(user))
            .map(|chart| chart.schema())
            .collect();
        let charts_label = if charts.is_empty() {
            None
        } else {
            self.charts_label.clone()
        };
        ListKpisSpec {
            items,
            charts,
            charts_label,
        }
    }

    /// Finds a detail chart widget by `id` for `GET {path}/_widgets/{id}`.
    pub(crate) fn find_chart(&self, id: &str) -> Option<DashboardWidget<U>> {
        self.charts
            .iter()
            .find(|chart| chart.id() == id)
            .map(|chart| DashboardWidget(Arc::clone(chart) as Arc<dyn ErasedWidget<U>>))
    }

    /// Evaluates KPI loaders and returns `200 ListKpisData`, isolating every error to `error: true`.
    pub(crate) async fn load_data(&self, panel: &Panel<U>, resource_slug: &str, user: Arc<U>) -> ListKpisData {
        let mut batch_map: HashMap<&'static str, laravel::Result<ListKpiValue>> = HashMap::new();
        if let Some(batch) = &self.batch {
            let ctx = WidgetContext::new(user.clone(), panel.timezone.clone());
            match (batch)(ctx).await {
                Ok(entries) => {
                    for (id, value) in entries {
                        batch_map.insert(id, value);
                    }
                }
                Err(error) => {
                    laravel::report(error.context(format!("Tinoleaf list KPIs `{resource_slug}` batch")));
                    return ListKpisData {
                        items: self.items.iter().map(|item| error_item(item.id)).collect(),
                    };
                }
            }
        }

        let mut items = Vec::with_capacity(self.items.len());
        for item in &self.items {
            if let Some(result) = batch_map.remove(item.id) {
                items.push(resolve_tile(resource_slug, item.id, result));
            } else if let Some(fetch) = &item.fetch {
                let ctx = WidgetContext::new(user.clone(), panel.timezone.clone());
                let result = (fetch)(ctx).await;
                items.push(resolve_tile(resource_slug, item.id, result));
            } else {
                laravel::report(laravel::abort_with(
                    500,
                    format!(
                        "Tinoleaf list KPI `{resource_slug}.{}` missing from load_batch result",
                        item.id
                    ),
                ));
                items.push(error_item(item.id));
            }
        }
        ListKpisData { items }
    }
}

fn error_item(id: &str) -> ListKpiItemData {
    ListKpiItemData {
        id: id.to_owned(),
        value: None,
        note: None,
        error: true,
    }
}

fn resolve_tile(resource_slug: &str, id: &str, result: laravel::Result<ListKpiValue>) -> ListKpiItemData {
    match result {
        Ok(val) => match val.value {
            Some(number) => ListKpiItemData {
                id: id.to_owned(),
                value: Some(number),
                note: val.note.filter(|text| !text.is_empty()),
                error: false,
            },
            None => {
                laravel::report(laravel::abort_with(
                    500,
                    format!("Tinoleaf list KPI `{resource_slug}.{id}` is not a finite number"),
                ));
                error_item(id)
            }
        },
        Err(error) => {
            laravel::report(error.context(format!("Tinoleaf list KPI `{resource_slug}.{id}`")));
            error_item(id)
        }
    }
}

fn is_iso_currency(code: &str) -> bool {
    code.len() == 3 && code.bytes().all(|byte| byte.is_ascii_uppercase())
}
