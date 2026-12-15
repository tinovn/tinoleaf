use std::any::TypeId;
use std::future::Future;
use std::sync::Arc;

use serde_json::{Number, Value};

use super::{DashboardWidget, ErasedWidget, WidgetBase};
use crate::column::ColumnSpec;
use crate::panel::Panel;
use crate::resource::BoxFuture;
use crate::schema::{self, Color, Icon, Locale, StatBadge, StatFormat, WidgetKind, WidgetSpan};
use crate::value::NumberLiteral;

/// What a widget's closure receives: the signed-in user, the panel's time zone (for "this month" or
/// daily bucketing), and the validated range key for chart widgets.
pub struct WidgetContext<U> {
    pub user: Arc<U>,
    pub timezone: String,
    pub range: Option<String>,
}

impl<U> WidgetContext<U> {
    /// Creates a widget context for `user` in `timezone` with no range selected.
    pub fn new(user: Arc<U>, timezone: impl Into<String>) -> Self {
        Self {
            user,
            timezone: timezone.into(),
            range: None,
        }
    }

    /// Sets the selected range key (e.g. `"14d"`).
    #[must_use]
    pub fn with_range(mut self, range: Option<impl Into<String>>) -> Self {
        self.range = range.map(Into::into);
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
        Box::pin(async move {
            let mut stats = Vec::with_capacity(self.stats.len());
            for stat in &self.stats {
                let context = WidgetContext::new(user.clone(), panel.timezone.clone());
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
        })
    }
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
