---
title: Dashboard period picker
navTitle: Period picker
groupTitle: Widgets
description: Page-level dashboard period selector in PHP with DashboardPeriod, panel time-zone boundaries, custom date ranges, and previous-period comparison.
order: 74
---

`Panel::dashboardPeriod(?DashboardPeriod)` adds a compact period selector to the right side of the dashboard `PageHeader`. It syncs bidirectionally with the URL (`?period=30d&compare=1` or `?period=custom&from=2026-12-01&to=2026-12-15&compare=1`), resolves midnight boundaries on the server with `CarbonImmutable` in `panel.timezone`, and exposes `ResolvedPeriod` to every widget through `$ctx->period`.

:::showcase widget-period

## Usage {#usage}

{{php-snippet:dashboard-period}}

## Configuring `DashboardPeriod` {#configuration}

- `DashboardPeriod::standard()` adds the four built-in presets (`today`, `7d`, `30d`, `quarter`) localized to `panel.locale`, defaulting to `30d` and `maxDays(366)`.
- `->defaultPeriod(PeriodPresetKind)` chooses the preset used when `?period=` is absent.
- `->allowCustom()` enables the custom date-range picker (`DateRangeInput`) accepting `YYYY-MM-DD` `from` and `to` bounds.
- `->allowCompare()` shows the `"Compare to previous"` switch; chain `->defaultCompare()` to turn comparison on by default.
- `->maxDays(int)` caps custom ranges (`1..731`, default `366`) to prevent multi-year scans. `PanelChecker` validates all constraints at boot.

```php check="DashboardPeriod,PeriodPresetKind,standard,defaultPeriod,allowCustom,allowCompare,defaultCompare,maxDays"
$period = DashboardPeriod::standard()
    ->defaultPeriod(PeriodPresetKind::Days30)
    ->allowCustom()
    ->allowCompare()
    ->defaultCompare()
    ->maxDays(366);
```

## Reading `$ctx->period` in widgets {#reading-in-widgets}

When `dashboardPeriod` is enabled on the panel, the readonly `$ctx->period` property on `WidgetContext` holds a `ResolvedPeriod`:

- `$period->start` and `$period->end`: UTC `CarbonImmutable` bounds `[00:00:00 from, 00:00:00 to + 1 day)` in `panel.timezone`.
- `$period->from`, `$period->to` (`YYYY-MM-DD`), and `$period->days` (inclusive calendar day count).
- `$period->previousStart` and `$period->previousEnd`: immediately preceding window of the same length (`previousEnd == start`) when comparison is active, or `null` when off.

Use `StatValue::of($current)->comparePrevious($current, $previous)` in `StatsWidget` to compute both the percent chip and locale-formatted `previous_value`, and `TableWidget::queryWithContext(...)` to scope table widgets by `$ctx->period`.

```php check="StatValue,WidgetContext,of,comparePrevious"
$makeRevenue = static function (WidgetContext $ctx, int $current, int $previous): StatValue {
    $value = StatValue::of($current);
    if ($ctx->period?->previousStart !== null) {
        $value = $value->comparePrevious($current, $previous);
    }

    return $value;
};
```

## HTTP validation order {#http-validation}

On `GET {path}/_widgets/{id}?period=&from=&to=&compare=&range=`:

1. Authentication (`401`), panel access (`403`), widget lookup (`404`), and widget visibility (`403`) run **before** period validation.
2. Unknown presets, `period=custom` without `allowCustom`, `from > to`, invalid dates, spans exceeding `maxDays`, or `compare=1` without `allowCompare` return `422 ValidationError`.
3. If a `ChartWidget` declares local `ranges` and receives an explicit `?range=`, that local range takes precedence for that chart card.

:::cards
- widgets/stats-widget | StatsWidget | Render KPI cards with trend badges and previous-period values.
- widgets/chart-widget | ChartWidget | Sync daily charts with the dashboard period while supporting local range overrides.
:::
