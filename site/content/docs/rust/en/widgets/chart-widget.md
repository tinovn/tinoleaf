---
title: ChartWidget
navTitle: ChartWidget
groupTitle: Widgets
description: Stacked bar, grouped bar, line, and hero area charts on the Rust dashboard built directly on tino-ui with range switching and panel time zones.
order: 73
---

`ChartWidget::make(id, title)` renders dashboard charts without adding any external charting library. The renderer maps five variants (`bar`, `grouped_bar`, `line`, `area_hero`, `donut`) directly onto `tino-ui`'s `BarChart`, `LineChart`, `AreaChart`, and `DonutChart`, fetches data independently from `GET {path}/_widgets/{id}?range=<key>`, supports pointer, touch, and keyboard point inspection (`Tab`, `ArrowLeft`, `ArrowRight`, `Home`, `End`), and optionally exposes a client-side `Chart | Table` toggle and CSV download.

:::showcase widget-chart

## Usage {#usage}

{{snippet:chart-widget}}

## Options {#options}

### `ChartWidget::make` and variants {#variants}

Create a chart widget with a unique slug `id` and a non-empty title. The default variant is a stacked vertical bar chart (`.bar()`), and you can switch to grouped bars (`.grouped_bar()`), multi-series lines (`.line()`), the dark hero surface (`.area_hero()`), or a proportional ring chart (`.donut()`).

```rust check="ChartWidget,ChartVariant,make,bar,grouped_bar,line,area_hero,donut,subtitle,span,WidgetSpan,Main"
ChartWidget::<User>::make("revenue-chart", "Daily revenue")
    .subtitle("Paid orders in the store time zone")
    .bar()
    .span(WidgetSpan::Main)
```

### Donut chart, Table view, and CSV download (`donut`, `table_view`, `csv_download`) {#donut-table-csv}

- `.donut()` draws a proportional ring from a single non-negative series (top `6` slices plus an aggregated `"Other"` slice, with absolute values and `%` on palette-independent hue tokens). Returning more than `1` series or any negative value fails that widget alone with `500`.
- `.table_view(true)` (off by default) adds a `Chart | Table` segmented toggle in the card header without refetching from the server (`donut` tables also include a `Share` column).
- `.csv_download(true)` (off by default) adds a client-side `Download CSV` button with UTF-8 BOM and spreadsheet formula neutralization.

```rust check="ChartWidget,make,donut,span,WidgetSpan,Side,number,table_view,csv_download"
ChartWidget::<User>::make("orders-by-status", "Orders by status")
    .donut()
    .span(WidgetSpan::Side)
    .number()
    .table_view(true)
    .csv_download(true)
```

### Value formatting (`number`, `money`, `percent`, `currency`) {#format}

Configure how tooltips and axis ticks format values for the active panel locale: `.number()`, `.money("VND")` (3-letter uppercase ISO 4217 code), or `.percent()`.

```rust check="ChartWidget,ChartValueFormat,make,money,number,percent,currency,format"
ChartWidget::<User>::make("revenue-chart", "Daily revenue")
    .money("VND")
    .y_axis(true)
    .highlight_last(true)
    .every(2)
```

### Y-axis, highlighted final bar, and label cadence (`y_axis`, `highlight_last`, `every`) {#axis-options}

- `.y_axis(true)` shows compact vertical axis ticks on bar charts.
- `.highlight_last(true)` emphasizes the final bar in brand color while muting earlier bars.
- `.every(n)` (`1..=31`) prints an x-axis label every `n` points while always keeping the last label visible.

### Time-range selector (`ranges`, `default_range`) {#ranges}

Declare up to `6` selectable `(key, label)` range options. The renderer draws a `Segmented` control in the card header and re-fetches `GET {path}/_widgets/{id}?range=<key>` on change. `Panel::check` rejects more than `6` ranges, duplicate or invalid slugs, empty labels, or a `default_range` missing from `ranges` at boot.

```rust check="ChartWidget,make,ranges,default_range"
ChartWidget::<User>::make("revenue-chart", "Daily revenue")
    .ranges([("7d", "7 days"), ("14d", "14 days"), ("30d", "30 days")])
    .default_range("14d")
```

### Data loading and authorization (`load`, `can_view`, `ChartData`, `ChartSeries`) {#load-and-auth}

The `.load(..)` closure receives `WidgetContext<U>` with the signed-in user (`ctx.user`), panel IANA time zone (`ctx.timezone()`), and validated range key (`ctx.range()`). Returned `ChartData` and `ChartSeries` values are validated before serialization:

- At most `366` labels and `8` series (`area_hero` allows at most `1` series).
- Every series must have the exact same length as `labels`.
- Every numeric value must be finite (`NaN` or infinity fails only that widget with an isolated `500`).

```rust check="ChartWidget,ChartData,ChartSeries,Color,make,can_view,load,new,summary,delta,delta_tone,series,color,Success"
ChartWidget::<User>::make("revenue-chart", "Daily revenue")
    .can_view(OrderResource::can_view_any)
    .load(|ctx| async move {
        let _tz = ctx.timezone();
        let _range = ctx.range();
        Ok(ChartData::new(["14/12", "15/12"])
            .summary("1.200.000 đ")
            .delta("+14,2%")
            .delta_tone(Color::Success)
            .series(ChartSeries::new("Revenue", [600_000_i64, 600_000_i64]).color(Color::Success)))
    })
```

> [!WARNING]
> Always restrict visibility with `.can_view(..)` and query records through `MyResource::query(&ctx.user)`. When bucketing by day, compute local `[00:00, …)` boundaries using `ctx.timezone()` so late-evening or post-midnight orders never drift across UTC day boundaries.

## Testing {#testing}

Call `ChartWidget::data(&ctx, range)` directly in unit tests to verify time-zone daily bucketing and payload validation:

```rust check="WidgetContext,ChartWidget,data,new"
let ctx = WidgetContext::new(user, "Asia/Ho_Chi_Minh");
let payload = chart.data(ctx, Some("7d")).await?;
```

:::cards
- widgets/dashboard-period | Dashboard period picker | Sync charts with the dashboard period while letting local `?range=` overrides win per card.
- widgets/stats-widget | StatsWidget | Pair KPI cards across the top row above your chart.
- widgets/table-widget | TableWidget | A latest-records table: give a wide table the whole row; pair only a narrow one (`span: Side`) with a chart (`span: Main`).
:::
