use std::any::TypeId;
use std::future::Future;
use std::sync::Arc;

use serde_json::{Number, Value};

use super::{DashboardWidget, ErasedWidget, ResolvedPeriod, WidgetBase};
use crate::column::ColumnSpec;
use crate::panel::Panel;
use crate::resource::BoxFuture;
use crate::schema::{self, Color, Icon, Locale, StatBadge, StatFormat, WidgetKind, WidgetSpan};
use crate::value::NumberLiteral;

/// Maximum number of trend points in `Stat.sparkline` (`schema/v1/tinoleaf.schema.json`).
const MAX_SPARKLINE_POINTS: usize = 60;

/// What a widget's closure receives: the signed-in user, the panel's time zone (for "this month" or
/// daily bucketing), the validated range key for chart widgets, and the resolved dashboard period
/// when [`Panel::dashboard_period`](crate::Panel::dashboard_period) is enabled.
pub struct WidgetContext<U> {
    pub user: Arc<U>,
    pub timezone: String,
    pub range: Option<String>,
    pub period: Option<ResolvedPeriod>,
}

impl<U> WidgetContext<U> {
    /// Creates a widget context for `user` in `timezone` with no range or period selected.
    pub fn new(user: Arc<U>, timezone: impl Into<String>) -> Self {
        Self {
            user,
            timezone: timezone.into(),
            range: None,
            period: None,
        }
    }

    /// Sets the selected range key (e.g. `"14d"`).
    #[must_use]
    pub fn with_range(mut self, range: Option<impl Into<String>>) -> Self {
        self.range = range.map(Into::into);
        self
    }

    /// Sets the resolved page-level dashboard period, if configured on the panel.
    #[must_use]
    pub fn with_period(mut self, period: Option<ResolvedPeriod>) -> Self {
        self.period = period;
        self
    }

    /// Signed-in user requesting the widget.
    #[must_use]
    pub fn user(&self) -> &U {
        &self.user
    }

    /// Panel IANA time zone (e.g. `"Asia/Ho_Chi_Minh"`).
    #[must_use]
    pub fn timezone(&self) -> &str {
        &self.timezone
    }

    /// Selected chart range key, if any.
    #[must_use]
    pub fn range(&self) -> Option<&str> {
        self.range.as_deref()
    }

    /// Resolved dashboard period, present when the panel enables `dashboard_period`.
    #[must_use]
    pub fn period(&self) -> Option<&ResolvedPeriod> {
        self.period.as_ref()
    }
}

type Fetch<U> = Arc<dyn Fn(WidgetContext<U>) -> BoxFuture<'static, laravel::Result<StatValue>> + Send + Sync>;

/// A row of numbers on the dashboard:
///
/// ```ignore
/// StatsWidget::make("tong-quan")
///     .can_view(OrderResource::can_view_any)
///     .stat(Stat::money("Doanh thu tháng", |ctx| async move { revenue(&ctx).await }).icon(Icon::Coins))
///     .stat(Stat::number("Đơn hàng", |ctx| async move {
///         Ok(OrderResource::query(&ctx.user).count().await?.into())
///     }))
/// ```
///
/// Everyone who may use the panel sees it unless `can_view` says otherwise, and the closures read
/// what they like: count through `R::query(&ctx.user)` and limit the widget with
/// `can_view(R::can_view_any)`, so that a user sees only numbers of records they may list.
pub struct StatsWidget<U> {
    base: WidgetBase<U>,
    stats: Vec<Stat<U>>,
}

impl<U: Send + Sync + 'static> StatsWidget<U> {
    /// `id` names the widget in `_widgets/{id}`: lowercase letters, digits and `-`.
    pub fn make(id: &str) -> Self {
        Self {
            base: WidgetBase::new(id),
            stats: Vec::new(),
        }
    }

    #[must_use]
    pub fn stat(mut self, stat: Stat<U>) -> Self {
        self.stats.push(stat);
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

    /// Who may see the widget, besides the panel's `access`. Default: everyone who may use the panel.
    #[must_use]
    pub fn can_view(mut self, can_view: fn(&U) -> bool) -> Self {
        self.base.can_view = Some(can_view);
        self
    }
}

impl<U: Send + Sync + 'static> From<StatsWidget<U>> for DashboardWidget<U> {
    fn from(widget: StatsWidget<U>) -> Self {
        Self(Arc::new(widget))
    }
}

impl<U: Send + Sync + 'static> ErasedWidget<U> for StatsWidget<U> {
    fn id(&self) -> &str {
        &self.base.id
    }

    fn schema(&self) -> schema::Widget {
        self.base.schema(WidgetKind::Stats)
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

    fn data<'a>(&'a self, panel: &'a Panel<U>, user: Arc<U>) -> BoxFuture<'a, laravel::Result<Value>> {
        self.data_with_period(panel, user, None, None)
    }

    fn data_with_period<'a>(
        &'a self,
        panel: &'a Panel<U>,
        user: Arc<U>,
        _range: Option<&'a str>,
        period: Option<ResolvedPeriod>,
    ) -> BoxFuture<'a, laravel::Result<Value>> {
        Box::pin(async move {
            let mut stats = Vec::with_capacity(self.stats.len());
            for stat in &self.stats {
                let context = WidgetContext::new(user.clone(), panel.timezone.clone()).with_period(period.clone());
                let value = (stat.fetch)(context).await?;
                stats.push(stat.schema(value, panel.locale)?);
            }
            Ok(serde_json::to_value(schema::StatsData { stats })?)
        })
    }
}

/// One number of a [`StatsWidget`]. The closure computes the value on every load; the renderer formats
/// it in the panel's language.
pub struct Stat<U> {
    label: String,
    format: StatFormat,
    currency: Option<String>,
    decimals: Option<u8>,
    description: Option<String>,
    icon: Option<Icon>,
    color: Option<Color>,
    fetch: Fetch<U>,
}

impl<U: Send + Sync + 'static> Stat<U> {
    fn new<F, Fut>(label: &str, format: StatFormat, fetch: F) -> Self
    where
        F: Fn(WidgetContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<StatValue>> + Send + 'static,
    {
        Self {
            label: label.to_owned(),
            format,
            currency: None,
            decimals: None,
            description: None,
            icon: None,
            color: None,
            fetch: Arc::new(move |context| Box::pin(fetch(context))),
        }
    }

    /// A count or quantity.
    pub fn number<F, Fut>(label: &str, fetch: F) -> Self
    where
        F: Fn(WidgetContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<StatValue>> + Send + 'static,
    {
        Self::new(label, StatFormat::Number, fetch)
    }

    /// An amount of money, in VND unless `currency(..)` says otherwise, in the stored unit (dong).
    pub fn money<F, Fut>(label: &str, fetch: F) -> Self
    where
        F: Fn(WidgetContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<StatValue>> + Send + 'static,
    {
        let mut stat = Self::new(label, StatFormat::Money, fetch);
        stat.currency = Some("VND".to_owned());
        stat
    }

    /// A percentage: `2.5` shows as 2,5%.
    pub fn percent<F, Fut>(label: &str, fetch: F) -> Self
    where
        F: Fn(WidgetContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<StatValue>> + Send + 'static,
    {
        Self::new(label, StatFormat::Percent, fetch)
    }

    #[must_use]
    pub fn currency(mut self, currency: impl Into<String>) -> Self {
        self.currency = Some(currency.into());
        self
    }

    /// Digits after the decimal point.
    #[must_use]
    pub fn decimals(mut self, decimals: u8) -> Self {
        self.decimals = Some(decimals);
        self
    }

    /// A line under the number, such as "so với tháng trước". A value's own description wins.
    #[must_use]
    pub fn description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    #[must_use]
    pub fn icon(mut self, icon: Icon) -> Self {
        self.icon = Some(icon);
        self
    }

    #[must_use]
    pub fn color(mut self, color: Color) -> Self {
        self.color = Some(color);
        self
    }

    fn schema(&self, value: StatValue, locale: Locale) -> laravel::Result<schema::Stat> {
        let Some(number) = value.value else {
            return Err(laravel::abort_with(
                500,
                format!("the stat `{}` is not a finite number", self.label),
            ));
        };
        let trend = value.trend.filter(|trend| trend.is_finite());
        let badge = value.badge.or_else(|| trend.map(|trend| trend_badge(trend, locale)));
        let previous_value = value.previous_value.filter(|text| !text.is_empty()).or_else(|| {
            value
                .previous_raw
                .filter(|n| n.is_finite())
                .map(|prev| format_stat_value(prev, self.format, self.currency.as_deref(), self.decimals, locale))
        });
        let sparkline = validate_sparkline(&self.label, value.sparkline)?;
        Ok(schema::Stat {
            label: self.label.clone(),
            value: number,
            format: self.format,
            currency: self.currency.clone(),
            decimals: self.decimals,
            description: value.description.or_else(|| self.description.clone()),
            badge,
            icon: self.icon,
            color: self.color,
            previous_value,
            sparkline,
        })
    }
}

fn validate_sparkline(label: &str, raw: Vec<Option<Number>>) -> laravel::Result<Vec<Number>> {
    if raw.len() > MAX_SPARKLINE_POINTS {
        return Err(laravel::abort_with(
            500,
            format!(
                "the stat `{label}` has {} sparkline points; maximum is {MAX_SPARKLINE_POINTS}",
                raw.len()
            ),
        ));
    }
    let mut points = Vec::with_capacity(raw.len());
    for (index, item) in raw.into_iter().enumerate() {
        let Some(number) = item else {
            return Err(laravel::abort_with(
                500,
                format!("the stat `{label}` has a non-finite sparkline value at index {index}"),
            ));
        };
        points.push(number);
    }
    if points.len() < 2 {
        return Ok(Vec::new());
    }
    Ok(points)
}

/// The value a stat's closure returns: a number, and optionally a trend or a badge and a description.
///
/// ```ignore
/// Ok(StatValue::new(revenue).trend(12.1))   // badge "+12,1%", green
/// Ok(cancelled_rate.into())
/// ```
#[derive(Clone, Debug)]
pub struct StatValue {
    /// `None` for NaN or infinity (a division by zero): the widget fails instead of the request.
    value: Option<Number>,
    trend: Option<f64>,
    badge: Option<StatBadge>,
    description: Option<String>,
    previous_value: Option<String>,
    previous_raw: Option<f64>,
    /// `None` marks a non-finite float rejected when building `schema::Stat`.
    sparkline: Vec<Option<Number>>,
}

impl StatValue {
    /// A NaN or infinite number (such as `0.0 / 0.0` on an empty shop) makes the widget answer `500`;
    /// return 0 or a badge such as "Chưa có dữ liệu" instead.
    pub fn new(value: impl NumberLiteral) -> Self {
        Self {
            value: value.is_finite().then(|| value.to_json()),
            trend: None,
            badge: None,
            description: None,
            previous_value: None,
            previous_raw: None,
            sparkline: Vec::new(),
        }
    }

    /// Change in percent, with its sign: a badge "+12,1%" (green when up, red when down). NaN or
    /// infinity (last period was 0) shows no badge.
    #[must_use]
    pub fn trend(mut self, percent: f64) -> Self {
        self.trend = Some(percent);
        self
    }

    /// A chip next to the number, such as "Cần xem". Wins over `trend`.
    #[must_use]
    pub fn badge(mut self, label: impl Into<String>, color: Color) -> Self {
        self.badge = Some(StatBadge {
            label: label.into(),
            color,
        });
        self
    }

    #[must_use]
    pub fn description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    /// Formatted value from the previous comparison period (e.g. `"42.100.000 đ"`).
    #[must_use]
    pub fn previous_value(mut self, value: impl Into<String>) -> Self {
        self.previous_value = Some(value.into());
        self
    }

    /// Records the previous period's raw value, formatting `previous_value` in the stat's format and
    /// panel locale and setting the percent `trend` chip when `previous > 0`.
    #[must_use]
    pub fn compare_previous(mut self, current: f64, previous: f64) -> Self {
        if previous.is_finite() {
            self.previous_raw = Some(previous);
            if current.is_finite() && previous > 0.0 {
                self.trend = Some((current - previous) / previous * 100.0);
            }
        }
        self
    }

    /// Attaches 2..=60 finite trend points drawn as a compact sparkline inside the KPI card.
    /// Lists with fewer than 2 points are omitted; > 60 points or NaN/Inf returns a 500 widget error.
    #[must_use]
    pub fn sparkline<I, N>(mut self, points: I) -> Self
    where
        I: IntoIterator<Item = N>,
        N: NumberLiteral,
    {
        self.sparkline = points
            .into_iter()
            .map(|point| point.is_finite().then(|| point.to_json()))
            .collect();
        self
    }
}

impl<T: NumberLiteral> From<T> for StatValue {
    fn from(value: T) -> Self {
        Self::new(value)
    }
}

/// `+12,1%` in Vietnamese, `+12.1%` in English; one decimal; green up, red down, grey flat.
fn trend_badge(percent: f64, locale: Locale) -> StatBadge {
    // Adding 0.0 turns `-0.0` (which prints as "-0,0%") into `0.0`.
    let rounded = (percent * 10.0).round() / 10.0 + 0.0;
    let sign = if rounded > 0.0 { "+" } else { "" };
    let mut label = format!("{sign}{rounded:.1}%");
    if locale == Locale::Vi {
        label = label.replace('.', ",");
    }
    let color = match rounded {
        r if r > 0.0 => Color::Success,
        r if r < 0.0 => Color::Danger,
        _ => Color::Neutral,
    };
    StatBadge { label, color }
}

/// Formats a numeric stat value for `Stat.previous_value` in the panel's locale.
fn format_stat_value(
    value: f64,
    format: StatFormat,
    currency: Option<&str>,
    decimals: Option<u8>,
    locale: Locale,
) -> String {
    match format {
        StatFormat::Money => {
            let code = currency.unwrap_or("VND");
            let dec = decimals.unwrap_or(0);
            let scaled = if dec > 0 {
                value / 10_f64.powi(i32::from(dec))
            } else {
                value
            };
            let formatted = format_grouped_number(scaled, dec, locale);
            if code == "VND" {
                if locale == Locale::Vi {
                    format!("{formatted} đ")
                } else {
                    format!("₫{formatted}")
                }
            } else {
                format!("{formatted} {code}")
            }
        }
        StatFormat::Percent => {
            let dec = decimals.unwrap_or(1);
            format!("{}%", format_grouped_number(value, dec, locale))
        }
        StatFormat::Number => {
            let dec = decimals.unwrap_or(0);
            format_grouped_number(value, dec, locale)
        }
    }
}

fn format_grouped_number(value: f64, decimals: u8, locale: Locale) -> String {
    let value = if value == 0.0 { 0.0 } else { value };
    let negative = value.is_sign_negative() && value != 0.0;
    let abs = value.abs();
    let prec = usize::from(decimals);
    let raw = format!("{abs:.prec$}");
    let (int_part, frac_part) = match raw.split_once('.') {
        Some((i, f)) => (i, Some(f)),
        None => (raw.as_str(), None),
    };
    let (thousands_sep, decimal_sep) = match locale {
        Locale::Vi => ('.', ','),
        Locale::En => (',', '.'),
    };
    let mut grouped = String::with_capacity(int_part.len() + int_part.len() / 3);
    for (idx, ch) in int_part.chars().enumerate() {
        let remaining = int_part.len() - idx;
        if idx > 0 && remaining.is_multiple_of(3) {
            grouped.push(thousands_sep);
        }
        grouped.push(ch);
    }
    let sign = if negative { "-" } else { "" };
    match frac_part {
        Some(f) if !f.is_empty() => format!("{sign}{grouped}{decimal_sep}{f}"),
        _ => format!("{sign}{grouped}"),
    }
}

#[cfg(test)]
mod tests {
    use super::trend_badge;
    use crate::schema::{Color, Locale};

    #[test]
    fn trends_read_like_the_design() {
        let badge = trend_badge(12.14, Locale::Vi);
        assert_eq!((badge.label.as_str(), badge.color), ("+12,1%", Color::Success));
        let badge = trend_badge(-3.0, Locale::En);
        assert_eq!((badge.label.as_str(), badge.color), ("-3.0%", Color::Danger));
        let badge = trend_badge(-0.04, Locale::Vi);
        assert_eq!((badge.label.as_str(), badge.color), ("0,0%", Color::Neutral));
    }
}
