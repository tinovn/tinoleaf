---
title: Dashboard period picker
navTitle: Period picker
groupTitle: Widgets
description: Page-level dashboard period selector in Rust with DashboardPeriod, panel time-zone boundaries, custom date ranges, and previous-period comparison.
order: 74
---

`Panel::dashboard_period(DashboardPeriod)` adds a compact period selector to the right side of the dashboard `PageHeader`. It syncs bidirectionally with the URL (`?period=30d&compare=1` or `?period=custom&from=2026-12-01&to=2026-12-15&compare=1`), resolves midnight boundaries on the server in `panel.timezone`, and delivers `ResolvedPeriod` to every `StatsWidget`, `ChartWidget`, and `TableWidget` through `WidgetContext`.

:::showcase widget-period

## Usage {#usage}

{{snippet:dashboard-period}}

## Configuring `DashboardPeriod` {#configuration}

- `DashboardPeriod::standard()` adds four built-in presets (`today`, `7d`, `30d`, `quarter`) localized to `panel.locale`, defaulting to `30d` with `max_days(366)`.
- `.default_period(PeriodKind)` chooses the preset applied when `?period=` is absent.
- `.allow_custom()` adds a custom range picker (`DateRangeInput`) accepting `YYYY-MM-DD` `from` and `to` bounds.
- `.allow_compare()` shows the `"Compare to previous"` switch; chain `.default_compare()` to turn comparison on by default.
- `.max_days(u16)` caps custom ranges (`1..=731`, default `366`) to prevent multi-year scans. `Panel::check` validates the configuration at startup.

```rust check="DashboardPeriod,PeriodKind,standard,default_period,allow_custom,allow_compare,default_compare,max_days,Days30"
let period = DashboardPeriod::standard()
    .default_period(PeriodKind::Days30)
    .allow_custom()
    .allow_compare()
    .default_compare()
    .max_days(366);
```

## Reading `ctx.period()` in widgets {#reading-in-widgets}

When `dashboard_period` is enabled on the panel, `ctx.period()` returns `Some(&ResolvedPeriod)`:

- `start` and `end`: UTC `Timestamp` bounds `[00:00:00 from, 00:00:00 to + 1 day)` in `panel.timezone`.
- `from`, `to` (`YYYY-MM-DD`), and `days` (inclusive calendar day count).
- `previous`: `Some((prev_start, prev_end))` covering the immediately preceding window of the exact same length (`prev_end == start`) when comparison is active, or `None` when off.

Use `StatValue::compare_previous(current, previous)` in `StatsWidget` to compute both the percent badge and locale-formatted `previous_value`, and `TableWidget::query_with_context(..)` to filter table widgets by `ctx.period()`.

```rust check="StatValue,WidgetContext,new,compare_previous,period"
fn build_revenue_stat(ctx: &WidgetContext<User>, current: i64, previous: Option<i64>) -> StatValue {
    let mut value = StatValue::new(current);
    if ctx.period().is_some_and(|p| p.previous.is_some())
        && let Some(prev) = previous
    {
        value = value.compare_previous(current as f64, prev as f64);
    }
    value
}
```

## HTTP validation order {#http-validation}

On `GET {path}/_widgets/{id}?period=&from=&to=&compare=&range=`:

1. Authentication (`401`), panel access (`403`), widget lookup (`404`), and widget visibility (`403`) run **before** period parameters are validated.
2. Unknown presets, `period=custom` without `allow_custom`, `from > to`, invalid dates, spans exceeding `max_days`, or `compare=1` without `allow_compare` return `422 ValidationError`.
3. If a `ChartWidget` declares local `ranges` and the user sends an explicit `?range=`, that local range takes precedence for that chart card.

:::cards
- widgets/stats-widget | StatsWidget | Render KPI cards with trend badges and previous-period values.
- widgets/chart-widget | ChartWidget | Sync daily charts with the dashboard period while supporting local range overrides.
:::
