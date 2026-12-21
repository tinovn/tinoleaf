---
title: ChartWidget
navTitle: ChartWidget
groupTitle: Widgets
description: Stacked bar, grouped bar, line, and hero area charts on the Go dashboard built directly on tino-ui with NewChartWidget, range switching, and panel time zones.
order: 73
---

`tinoleaf.NewChartWidget[U](id, title)` renders time-series charts on the dashboard without any external charting library. The renderer maps four variants (`bar`, `grouped_bar`, `line`, `area_hero`) directly onto `tino-ui`'s `BarChart`, `LineChart`, and `AreaChart`, loads data independently from `GET {path}/_widgets/{id}?range=<key>`, and supports pointer, touch, and keyboard point inspection (`Tab`, `ArrowLeft`, `ArrowRight`, `Home`, `End`).

:::showcase widget-chart

## Usage {#usage}

{{go-snippet:chart-widget}}

## Options {#options}

### `NewChartWidget` and variants {#variants}

Create a chart widget with a unique slug `id` and a non-empty title. The default variant is a stacked vertical bar chart (`.Bar()`), and you can switch to grouped bars (`.GroupedBar()`), multi-series lines (`.Line()`), or the dark hero surface (`.AreaHero()`).

```go check="NewChartWidget,Subtitle,Bar,GroupedBar,Line,AreaHero,Span,WidgetSpanMain"
tinoleaf.NewChartWidget[models.User]("revenue-chart", "Daily revenue").
	Subtitle("Paid orders in the store time zone").
	Bar().
	Span(schema.WidgetSpanMain)
```

### Value formatting (`Number`, `Money`, `Percent`, `Currency`) {#format}

Choose how tooltips and axis ticks format values for the panel locale: `.Number()`, `.Money("VND")` (3-letter uppercase ISO 4217 code), or `.Percent()`.

```go check="NewChartWidget,Money,YAxis,HighlightLast,Every"
tinoleaf.NewChartWidget[models.User]("revenue-chart", "Daily revenue").
	Money("VND").
	YAxis(true).
	HighlightLast(true).
	Every(2)
```

### Y-axis, highlighted final bar, and label cadence (`YAxis`, `HighlightLast`, `Every`) {#axis-options}

- `.YAxis(true)` displays compact vertical axis ticks on bar charts.
- `.HighlightLast(true)` emphasizes the final bar in brand color while muting earlier bars.
- `.Every(n)` (`1..=31`) renders an x-axis label every `n` bars while always keeping the final label visible.

### Time-range selector (`Ranges`, `DefaultRange`) {#ranges}

Declare up to `6` selectable ranges with `tinoleaf.ChartRange{Key, Label}`. The renderer draws a `Segmented` control in the card header and re-fetches `GET {path}/_widgets/{id}?range=<key>` on selection. Boot checks reject more than `6` ranges, duplicate or invalid slugs, empty labels, or a `DefaultRange` missing from `Ranges`.

```go check="NewChartWidget,Ranges,ChartRange,DefaultRange"
tinoleaf.NewChartWidget[models.User]("revenue-chart", "Daily revenue").
	Ranges(
		tinoleaf.ChartRange{Key: "7d", Label: "7 days"},
		tinoleaf.ChartRange{Key: "14d", Label: "14 days"},
		tinoleaf.ChartRange{Key: "30d", Label: "30 days"},
	).
	DefaultRange("14d")
```

### Data loading and authorization (`Load`, `CanView`, `NewChartData`, `NewChartSeries`) {#load-and-auth}

The `.Load(..)` callback receives `tinoleaf.WidgetContext[U]` containing `ctx.User`, `ctx.Timezone` (`*time.Location`), and the validated range key (`ctx.Range`). Returned `ChartData` and `ChartSeries` payloads are validated before JSON encoding:

- At most `366` labels and `8` series (`AreaHero` allows at most `1` series).
- Every series must have the same length as `Labels`.
- Every value must be finite (`NaN` or `Inf` fails only that widget with an isolated `500`).

```go check="NewChartWidget,CanView,Load,WidgetContext,ChartData,NewChartData,Summary,Delta,DeltaTone,Series,NewChartSeries,Color,ColorSuccess"
tinoleaf.NewChartWidget[models.User]("revenue-chart", "Daily revenue").
	CanView(orders.CanViewAny).
	Load(func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.ChartData, error) {
		_ = ctx.Timezone
		_ = ctx.Range
		return tinoleaf.NewChartData([]string{"14/12", "15/12"}).
			Summary("1.200.000 đ").
			Delta("+14,2%").
			DeltaTone(schema.ColorSuccess).
			Series(tinoleaf.NewChartSeries("Revenue", []float64{600000, 600000}).Color(schema.ColorSuccess)), nil
	})
```

> [!WARNING]
> Always restrict visibility with `.CanView(..)` and query through `resource.Query(ctx, ctx.User)`. When grouping by day, compute local `00:00` boundaries with `ctx.Timezone` so late-night or post-midnight orders do not shift across UTC dates.

## Testing {#testing}

Call `chart.Data(ctx, "7d")` directly in unit tests to verify local-timezone daily bucketing and payload validation:

```go check="WidgetContext,Data"
ctx := tinoleaf.WidgetContext[models.User]{Context: r, User: user, Timezone: zone}
payload, err := chart.Data(ctx, "7d")
```

:::cards
- widgets/dashboard-period | Dashboard period picker | Sync charts with the dashboard period while letting local `?range=` overrides win per card.
- widgets/stats-widget | StatsWidget | Pair KPI cards across the top row above your chart.
- widgets/table-widget | TableWidget | A latest-records table: give a wide table the whole row; pair only a narrow one (`WidgetSpanSide`) with a chart (`WidgetSpanMain`).
:::
