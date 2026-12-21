---
title: Dashboard period picker
navTitle: Period picker
groupTitle: Widgets
description: Page-level dashboard period selector in Go with DashboardPeriod, panel time-zone boundaries, custom date ranges, and previous-period comparison.
order: 74
---

`Panel.DashboardPeriod(*DashboardPeriod)` adds a compact period selector to the right side of the dashboard `PageHeader`. It syncs bidirectionally with the URL (`?period=30d&compare=1` or `?period=custom&from=2026-12-01&to=2026-12-15&compare=1`), resolves midnight boundaries on the server in `panel.timezone`, and exposes `*ResolvedPeriod` to every widget via `ctx.Period` and `tinoleaf.PeriodFromContext(ctx)`.

:::showcase widget-period

## Usage {#usage}

{{go-snippet:dashboard-period}}

## Configuring `DashboardPeriod` {#configuration}

- `tinoleaf.StandardDashboardPeriod()` configures the four built-in presets (`today`, `7d`, `30d`, `quarter`) localized to `panel.Locale`, defaulting to `30d` and `MaxDays(366)`.
- `.Default(schema.PeriodPresetKind)` sets the preset used when `?period=` is absent.
- `.AllowCustom()` enables the custom date-range picker (`DateRangeInput`) accepting `YYYY-MM-DD` `from` and `to` bounds.
- `.AllowCompare()` shows the `"Compare to previous"` switch; chain `.DefaultCompare()` to enable comparison by default.
- `.MaxDays(int)` caps custom ranges (`1..731`, default `366`) to prevent multi-year scans. Panel boot checks reject invalid configs.

```go check="StandardDashboardPeriod,Default,AllowCustom,AllowCompare,DefaultCompare,MaxDays,PeriodPreset30d"
period := tinoleaf.StandardDashboardPeriod().
	Default(schema.PeriodPreset30d).
	AllowCustom().
	AllowCompare().
	DefaultCompare().
	MaxDays(366)
```

## Reading the period in widgets {#reading-in-widgets}

When `DashboardPeriod` is configured on the panel, both `ctx.Period` and `tinoleaf.PeriodFromContext(ctx)` return `*ResolvedPeriod`:

- `Start` and `End`: UTC `time.Time` bounds `[00:00:00 from, 00:00:00 to + 1 day)` in `panel.timezone`.
- `From`, `To` (`YYYY-MM-DD`), and `Days` (inclusive calendar day count).
- `PrevStart`, `PrevEnd`: `*time.Time` bounds for the immediately preceding window of the same length (`*PrevEnd == Start`) when comparison is active, or `nil` when off.

Use `StatValue.ComparePrevious(current, previous)` in `NewStatsWidget` to populate both the percent badge and locale-formatted `PreviousValue`, and `TableWidget.QueryWithContext(..)` to narrow table widgets by `ctx.Period`.

```go check="PeriodFromContext,WidgetContext,StatValue,Value,ComparePrevious"
func buildRevenueStat(ctx tinoleaf.WidgetContext[models.User], current, previous int64) tinoleaf.StatValue {
	val := tinoleaf.Value(current)
	if p := tinoleaf.PeriodFromContext(ctx); p != nil && p.PrevStart != nil {
		val = val.ComparePrevious(float64(current), float64(previous))
	}
	return val
}
```

## HTTP validation order {#http-validation}

On `GET {path}/_widgets/{id}?period=&from=&to=&compare=&range=`:

1. Authentication (`401`), panel access (`403`), widget lookup (`404`), and widget visibility (`403`) run **before** period validation.
2. Unknown presets, `period=custom` without `AllowCustom`, `from > to`, invalid dates, spans exceeding `MaxDays`, or `compare=1` without `AllowCompare` answer `422 ValidationError`.
3. If a `ChartWidget` declares local `Ranges` and receives an explicit `?range=`, that local range takes precedence for that chart card.

:::cards
- widgets/stats-widget | StatsWidget | Render KPI cards with trend badges and previous-period values.
- widgets/chart-widget | ChartWidget | Sync daily charts with the dashboard period while supporting local range overrides.
:::
