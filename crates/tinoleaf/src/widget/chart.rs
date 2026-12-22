use std::any::TypeId;
use std::collections::HashSet;
use std::future::Future;
use std::sync::Arc;

use serde_json::{Number, Value};

use super::{DashboardWidget, ErasedWidget, ResolvedPeriod, WidgetBase, WidgetContext};
use crate::column::ColumnSpec;
use crate::panel::Panel;
use crate::panel_check::valid_slug;
use crate::resource::BoxFuture;
use crate::schema::{
    self, ChartRangeOption, ChartSeriesData, ChartValueFormat, ChartVariant, ChartWidgetData, Color, WidgetKind,
    WidgetSpan,
};
use crate::value::NumberLiteral;

/// Maximum number of x-axis labels in a `ChartWidgetData` response (`schema/v1/tinoleaf.schema.json`).
const MAX_CHART_LABELS: usize = 366;

/// Maximum number of series in a `ChartWidgetData` response (`schema/v1/tinoleaf.schema.json`).
const MAX_CHART_SERIES: usize = 8;

/// Maximum number of selectable time range options on a `ChartWidget` (`schema/v1/tinoleaf.schema.json`).
const MAX_CHART_RANGES: usize = 6;

type ChartFetch<U> = Arc<dyn Fn(WidgetContext<U>) -> BoxFuture<'static, laravel::Result<ChartData>> + Send + Sync>;

/// A dashboard chart widget backed by `tino-ui`'s `BarChart`, `LineChart`, or `AreaChart`:
///
/// ```ignore
/// ChartWidget::<User>::make("revenue-chart", "Doanh thu theo ngày")
///     .subtitle("Đơn đã thanh toán theo múi giờ cửa hàng")
///     .bar()
///     .span(WidgetSpan::Main)
///     .money("VND")
///     .y_axis(true)
///     .highlight_last(true)
///     .every(2)
///     .ranges([("7d", "7 ngày"), ("14d", "14 ngày"), ("30d", "30 ngày")])
///     .default_range("14d")
///     .can_view(OrderResource::can_view_any)
///     .load(|ctx| async move { /* ... */ })
/// ```
///
/// Everyone who may use the panel sees it unless `can_view` says otherwise. Query through
/// `R::query(&ctx.user)` and restrict visibility with `.can_view(R::can_view_any)` so users only
/// see chart figures for records they may list.
pub struct ChartWidget<U> {
    base: WidgetBase<U>,
    subtitle: Option<String>,
    variant: ChartVariant,
    format: Option<ChartValueFormat>,
    currency: Option<String>,
    y_axis: bool,
    highlight_last: bool,
    every: Option<u8>,
    ranges: Vec<ChartRangeOption>,
    default_range: Option<String>,
    table_view: bool,
    csv_download: bool,
    fetch: Option<ChartFetch<U>>,
}

impl<U: Send + Sync + 'static> ChartWidget<U> {
    /// `id` names the widget in `_widgets/{id}`: lowercase letters, digits and `-`.
    /// Defaults to the stacked vertical bar variant (`.bar()`).
    pub fn make(id: &str, title: impl Into<String>) -> Self {
        let mut base = WidgetBase::new(id);
        base.title = Some(title.into());
        Self {
            base,
            subtitle: None,
            variant: ChartVariant::Bar,
            format: None,
            currency: None,
            y_axis: false,
            highlight_last: false,
            every: None,
            ranges: Vec::new(),
            default_range: None,
            table_view: false,
            csv_download: false,
            fetch: None,
        }
    }

    /// Heading shown on the chart card.
    #[must_use]
    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.base.title = Some(title.into());
        self
    }

    /// Supporting text shown under the title.
    #[must_use]
    pub fn subtitle(mut self, subtitle: impl Into<String>) -> Self {
        self.subtitle = Some(subtitle.into());
        self
    }

    /// Width on the dashboard: `full`, `main` (two thirds) or `side` (one third).
    #[must_use]
    pub fn span(mut self, span: WidgetSpan) -> Self {
        self.base.span = Some(span);
        self
    }

    /// Explicit visual variant (`bar`, `grouped_bar`, `line`, `area_hero`).
    #[must_use]
    pub fn variant(mut self, variant: ChartVariant) -> Self {
        self.variant = variant;
        self
    }

    /// Stacked vertical bar chart (`BarChart`, `mode="stacked"`).
    #[must_use]
    pub fn bar(mut self) -> Self {
        self.variant = ChartVariant::Bar;
        self
    }

    /// Grouped vertical bar chart (`BarChart`, `mode="grouped"`).
    #[must_use]
    pub fn grouped_bar(mut self) -> Self {
        self.variant = ChartVariant::GroupedBar;
        self
    }

    /// Multi-series line chart (`LineChart`).
    #[must_use]
    pub fn line(mut self) -> Self {
        self.variant = ChartVariant::Line;
        self
    }

    /// Hero dark-surface single-series area chart (`AreaChart`).
    #[must_use]
    pub fn area_hero(mut self) -> Self {
        self.variant = ChartVariant::AreaHero;
        self
    }

    /// Proportional ring chart (`DonutChart`): single non-negative series, up to 6 slices + "Khác".
    #[must_use]
    pub fn donut(mut self) -> Self {
        self.variant = ChartVariant::Donut;
        self
    }

    /// Enables the "Biểu đồ | Bảng số" toggle in the card header. Default: `false` (off).
    #[must_use]
    pub fn table_view(mut self, enabled: bool) -> Self {
        self.table_view = enabled;
        self
    }

    /// Enables the client-side CSV download button in the card header. Default: `false` (off).
    #[must_use]
    pub fn csv_download(mut self, enabled: bool) -> Self {
        self.csv_download = enabled;
        self
    }

    /// Value formatting mode for axis ticks and tooltips.
    #[must_use]
    pub fn format(mut self, format: ChartValueFormat) -> Self {
        self.format = Some(format);
        self
    }

    /// Formats chart values as plain locale-grouped numbers.
    #[must_use]
    pub fn number(mut self) -> Self {
        self.format = Some(ChartValueFormat::Number);
        self.currency = None;
        self
    }

    /// Formats chart values as minor-unit money in the given ISO 4217 currency (e.g. `"VND"`).
    #[must_use]
    pub fn money(mut self, currency: impl Into<String>) -> Self {
        self.format = Some(ChartValueFormat::Money);
        self.currency = Some(currency.into());
        self
    }

    /// Formats chart values as percentages.
    #[must_use]
    pub fn percent(mut self) -> Self {
        self.format = Some(ChartValueFormat::Percent);
        self.currency = None;
        self
    }

    /// ISO 4217 currency code (e.g. `"VND"`, `"USD"`) when `format` is `ChartValueFormat::Money`.
    #[must_use]
    pub fn currency(mut self, currency: impl Into<String>) -> Self {
        self.currency = Some(currency.into());
        self
    }

    /// Shows or hides the compact y-axis tick column on bar charts.
    #[must_use]
    pub fn y_axis(mut self, y_axis: bool) -> Self {
        self.y_axis = y_axis;
        self
    }

    /// Emphasizes the final bar in brand color while muting earlier bars.
    #[must_use]
    pub fn highlight_last(mut self, highlight_last: bool) -> Self {
        self.highlight_last = highlight_last;
        self
    }

    /// Displays an x-axis label every `every` points (1 to 31); the last label is always shown.
    #[must_use]
    pub fn every(mut self, every: u8) -> Self {
        self.every = Some(every);
        self
    }

    /// Declares up to 6 selectable time-range options (`(key, label)`).
    #[must_use]
    pub fn ranges<I, K, L>(mut self, ranges: I) -> Self
    where
        I: IntoIterator<Item = (K, L)>,
        K: Into<String>,
        L: Into<String>,
    {
        self.ranges = ranges
            .into_iter()
            .map(|(key, label)| ChartRangeOption {
                key: key.into(),
                label: label.into(),
            })
            .collect();
        self
    }

    /// Appends one selectable time-range option.
    #[must_use]
    pub fn range(mut self, key: impl Into<String>, label: impl Into<String>) -> Self {
        self.ranges.push(ChartRangeOption {
            key: key.into(),
            label: label.into(),
        });
        self
    }

    /// Range key selected by default; must match one entry in `ranges`.
    #[must_use]
    pub fn default_range(mut self, key: impl Into<String>) -> Self {
        self.default_range = Some(key.into());
        self
    }

    /// Who may see the widget, besides the panel's `access`. Default: everyone who may use the panel.
    #[must_use]
    pub fn can_view(mut self, can_view: fn(&U) -> bool) -> Self {
        self.base.can_view = Some(can_view);
        self
    }

    /// Async loader computing the chart's labels and series from the signed-in user, panel timezone,
    /// and validated range key.
    #[must_use]
    pub fn load<F, Fut>(mut self, fetch: F) -> Self
    where
        F: Fn(WidgetContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<ChartData>> + Send + 'static,
    {
        self.fetch = Some(Arc::new(move |ctx| Box::pin(fetch(ctx))));
        self
    }

    /// Widget identifier in `GET {path}/_widgets/{id}`.
    #[must_use]
    pub fn id(&self) -> &str {
        &self.base.id
    }

    /// Declared range options for this chart widget.
    #[must_use]
    pub fn ranges_schema(&self) -> &[ChartRangeOption] {
        &self.ranges
    }

    /// Default range key configured on this widget, if any.
    #[must_use]
    pub fn default_range_key(&self) -> Option<&str> {
        self.default_range.as_deref()
    }

    /// Returns `true` when `range` matches one of this widget's declared `ranges`.
    #[must_use]
    pub fn is_valid_range(&self, range: &str) -> bool {
        !self.ranges.is_empty() && self.ranges.iter().any(|option| option.key == range)
    }

    /// Resolves the effective range passed into `load`: the requested `range`, else `default_range`,
    /// else the first declared range (or `None` when the widget has no ranges).
    #[must_use]
    pub fn resolve_range<'a>(&'a self, range: Option<&'a str>) -> Option<&'a str> {
        range
            .or(self.default_range.as_deref())
            .or_else(|| self.ranges.first().map(|option| option.key.as_str()))
    }

    /// Builds the schema v1 `Widget` description emitted in `_schema?page=`.
    #[must_use]
    pub fn schema(&self) -> schema::Widget {
        self.base.schema(WidgetKind::Chart {
            subtitle: self.subtitle.clone(),
            variant: self.variant,
            format: self.format,
            currency: self.currency.clone(),
            y_axis: self.y_axis,
            highlight_last: self.highlight_last,
            every: self.every,
            ranges: self.ranges.clone(),
            default_range: self.default_range.clone(),
            table_view: self.table_view,
            csv_download: self.csv_download,
        })
    }

    /// Runs the widget's loader for `ctx` and optional `range`, validating the returned data against
    /// the schema v1 contract (≤ 366 labels, ≤ 8 series, ≤ 1 series for `area_hero`, matching lengths,
    /// finite numbers only). Intended for the `_widgets/{id}` endpoint handler and direct tests.
    pub async fn data(&self, mut ctx: WidgetContext<U>, range: Option<&str>) -> laravel::Result<ChartWidgetData> {
        let id = &self.base.id;
        if let Some(requested) = range
            && !self.is_valid_range(requested)
        {
            return Err(laravel::abort_with(
                422,
                format!("chart widget `{id}` does not accept range `{requested}`"),
            ));
        }
        let Some(fetch) = &self.fetch else {
            return Err(laravel::abort_with(
                500,
                format!("chart widget `{id}` has no load handler"),
            ));
        };
        let effective = match range {
            Some(requested) => Some(requested.to_owned()),
            None if ctx.period.is_some() => None,
            None => self.resolve_range(None).map(str::to_owned),
        };
        ctx.range = effective;
        let raw = fetch(ctx).await?;
        validate_chart_data(id, self.variant, raw)
    }

    /// Boot-time configuration checks called by `Panel::check`.
    pub(crate) fn check_config(&self) -> Result<(), String> {
        let id = &self.base.id;
        if self.base.title.as_deref().is_none_or(|t| t.trim().is_empty()) {
            return Err(format!("chart widget `{id}` needs a non-empty title."));
        }
        if self.fetch.is_none() {
            return Err(format!("chart widget `{id}` has no `.load(..)` handler."));
        }
        if let Some(every) = self.every
            && !(1..=31).contains(&every)
        {
            return Err(format!("chart widget `{id}`: every({every}) must be between 1 and 31."));
        }
        if let Some(currency) = &self.currency
            && !is_iso_currency(currency)
        {
            return Err(format!(
                "chart widget `{id}`: currency `{currency}` must be a 3-letter uppercase ISO 4217 code."
            ));
        }
        if self.ranges.len() > MAX_CHART_RANGES {
            return Err(format!(
                "chart widget `{id}` has {} ranges; at most {MAX_CHART_RANGES}.",
                self.ranges.len()
            ));
        }
        let mut keys = HashSet::with_capacity(self.ranges.len());
        for option in &self.ranges {
            if !valid_slug(&option.key) {
                return Err(format!(
                    "chart widget `{id}`: range key `{}` must use lowercase letters, digits and `-`.",
                    option.key
                ));
            }
            if !keys.insert(option.key.as_str()) {
                return Err(format!("chart widget `{id}`: duplicate range key `{}`.", option.key));
            }
            if option.label.trim().is_empty() {
                return Err(format!(
                    "chart widget `{id}`: range `{}` needs a non-empty label.",
                    option.key
                ));
            }
        }
        if let Some(default_range) = &self.default_range {
            if !valid_slug(default_range) {
                return Err(format!(
                    "chart widget `{id}`: default_range `{default_range}` must use lowercase letters, digits and `-`."
                ));
            }
            if !keys.contains(default_range.as_str()) {
                return Err(format!(
                    "chart widget `{id}`: default_range `{default_range}` is not listed in `ranges`."
                ));
            }
        }
        Ok(())
    }
}

impl<U: Send + Sync + 'static> From<ChartWidget<U>> for DashboardWidget<U> {
    fn from(widget: ChartWidget<U>) -> Self {
        Self(Arc::new(widget))
    }
}

impl<U: Send + Sync + 'static> ErasedWidget<U> for ChartWidget<U> {
    fn id(&self) -> &str {
        &self.base.id
    }

    fn schema(&self) -> schema::Widget {
        ChartWidget::schema(self)
    }

    fn visible(&self, user: &U) -> bool {
        self.base.allows(user)
    }

    fn resource(&self) -> Option<(&'static str, TypeId)> {
        None
    }

    fn limit(&self) -> Option<u64> {
        None
    }

    fn columns(&self) -> &[ColumnSpec] {
        &[]
    }

    fn check(&self) -> Result<(), String> {
        self.check_config()
    }

    fn data<'a>(&'a self, panel: &'a Panel<U>, user: Arc<U>) -> BoxFuture<'a, laravel::Result<Value>> {
        self.data_in_range(panel, user, None)
    }

    fn accepts_range(&self, range: &str) -> bool {
        self.is_valid_range(range)
    }

    fn data_in_range<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        range: Option<&'a str>,
    ) -> BoxFuture<'a, laravel::Result<Value>> {
        self.data_with_period(panel, user, range, None)
    }

    fn data_with_period<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        range: Option<&'a str>,
        period: Option<ResolvedPeriod>,
    ) -> BoxFuture<'a, laravel::Result<Value>> {
        Box::pin(async move {
            let ctx = WidgetContext::new(user, panel.timezone.clone()).with_period(period);
            let data = ChartWidget::data(self, ctx, range).await?;
            Ok(serde_json::to_value(data)?)
        })
    }
}

/// Data returned by a [`ChartWidget`]'s `.load(..)` closure.
#[derive(Clone, Debug)]
pub struct ChartData {
    labels: Vec<String>,
    series: Vec<ChartSeries>,
    summary: Option<String>,
    delta: Option<String>,
    delta_tone: Option<Color>,
}

impl ChartData {
    /// Creates chart data with x-axis `labels` (at most 366).
    pub fn new<I, S>(labels: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        Self {
            labels: labels.into_iter().map(Into::into).collect(),
            series: Vec::new(),
            summary: None,
            delta: None,
            delta_tone: None,
        }
    }

    /// Appends a named numeric series (at most 8 total; at most 1 for `area_hero`).
    #[must_use]
    pub fn series(mut self, series: ChartSeries) -> Self {
        self.series.push(series);
        self
    }

    /// Formatted headline figure shown on the chart card (e.g. `"140.570.000 đ"`).
    #[must_use]
    pub fn summary(mut self, summary: impl Into<String>) -> Self {
        self.summary = Some(summary.into());
        self
    }

    /// Short period-over-period change chip (e.g. `"+14,2%"`).
    #[must_use]
    pub fn delta(mut self, delta: impl Into<String>) -> Self {
        self.delta = Some(delta.into());
        self
    }

    /// Semantic color for the `delta` chip.
    #[must_use]
    pub fn delta_tone(mut self, tone: Color) -> Self {
        self.delta_tone = Some(tone);
        self
    }
}

/// One named numeric series inside [`ChartData`].
#[derive(Clone, Debug)]
pub struct ChartSeries {
    name: String,
    color: Option<Color>,
    /// `None` marks a non-finite floating-point value (NaN or infinity), rejected when validating data.
    values: Vec<Option<Number>>,
}

impl ChartSeries {
    /// Creates a series from a display `name` and numeric `values`. Non-finite floats (`NaN`, `±Inf`)
    /// are recorded and fail the widget with `500` instead of emitting invalid JSON.
    pub fn new<I, N>(name: impl Into<String>, values: I) -> Self
    where
        I: IntoIterator<Item = N>,
        N: NumberLiteral,
    {
        Self {
            name: name.into(),
            color: None,
            values: values
                .into_iter()
                .map(|value| value.is_finite().then(|| value.to_json()))
                .collect(),
        }
    }

    /// Semantic color mapped by the renderer to a `tino-ui` design token.
    #[must_use]
    pub fn color(mut self, color: Color) -> Self {
        self.color = Some(color);
        self
    }
}

fn is_iso_currency(code: &str) -> bool {
    code.len() == 3 && code.bytes().all(|b| b.is_ascii_uppercase())
}

fn validate_chart_data(id: &str, variant: ChartVariant, raw: ChartData) -> laravel::Result<ChartWidgetData> {
    if raw.labels.len() > MAX_CHART_LABELS {
        return Err(laravel::abort_with(
            500,
            format!(
                "chart widget `{id}` returned {} labels; maximum is {MAX_CHART_LABELS}",
                raw.labels.len()
            ),
        ));
    }
    if raw.series.len() > MAX_CHART_SERIES {
        return Err(laravel::abort_with(
            500,
            format!(
                "chart widget `{id}` returned {} series; maximum is {MAX_CHART_SERIES}",
                raw.series.len()
            ),
        ));
    }
    if variant == ChartVariant::AreaHero && raw.series.len() > 1 {
        return Err(laravel::abort_with(
            500,
            format!(
                "chart widget `{id}` with variant `area_hero` returned {} series; at most 1 is allowed",
                raw.series.len()
            ),
        ));
    }
    if variant == ChartVariant::Donut && raw.series.len() > 1 {
        return Err(laravel::abort_with(
            500,
            format!(
                "chart widget `{id}` with variant `donut` returned {} series; at most 1 is allowed",
                raw.series.len()
            ),
        ));
    }

    let expected_len = raw.labels.len();
    let mut series = Vec::with_capacity(raw.series.len());
    for (series_index, entry) in raw.series.into_iter().enumerate() {
        if entry.name.trim().is_empty() {
            return Err(laravel::abort_with(
                500,
                format!("chart widget `{id}` series #{series_index} has an empty name"),
            ));
        }
        if entry.values.len() != expected_len {
            return Err(laravel::abort_with(
                500,
                format!(
                    "chart widget `{id}` series `{}` has {} values, expected {expected_len} to match labels",
                    entry.name,
                    entry.values.len()
                ),
            ));
        }
        let mut values = Vec::with_capacity(entry.values.len());
        for (point_index, item) in entry.values.into_iter().enumerate() {
            let Some(number) = item else {
                return Err(laravel::abort_with(
                    500,
                    format!(
                        "chart widget `{id}` series `{}` has a non-finite number at index {point_index}",
                        entry.name
                    ),
                ));
            };
            if variant == ChartVariant::Donut && number.as_f64().is_some_and(|n| n < 0.0) {
                return Err(laravel::abort_with(
                    500,
                    format!(
                        "chart widget `{id}` with variant `donut` series `{}` has a negative value at index {point_index}",
                        entry.name
                    ),
                ));
            }
            values.push(number);
        }
        series.push(ChartSeriesData {
            name: entry.name,
            color: entry.color,
            values,
        });
    }

    Ok(ChartWidgetData {
        labels: raw.labels,
        series,
        summary: raw.summary,
        delta: raw.delta,
        delta_tone: raw.delta_tone,
    })
}
