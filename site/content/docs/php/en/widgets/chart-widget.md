---
title: ChartWidget
navTitle: ChartWidget
groupTitle: Widgets
description: Stacked bar, grouped bar, line, and hero area charts on the PHP dashboard built directly on tino-ui with ChartWidget, range switching, and panel time zones.
order: 73
---

`ChartWidget::make($id, $title)` renders dashboard charts without any external charting library. The renderer maps five variants (`bar`, `grouped_bar`, `line`, `area_hero`, `donut`) directly onto `tino-ui`'s `BarChart`, `LineChart`, `AreaChart`, and `DonutChart`, loads data independently from `GET {path}/_widgets/{id}?range=<key>`, supports pointer, touch, and keyboard point inspection (`Tab`, `ArrowLeft`, `ArrowRight`, `Home`, `End`), and optionally exposes a client-side `Chart | Table` toggle and CSV download.

:::showcase widget-chart

## Usage {#usage}

{{php-snippet:chart-widget}}

## Options {#options}

### `ChartWidget::make` and variants {#variants}

Create a chart widget with a unique slug `$id` and a non-empty title. The default variant is a stacked vertical bar chart (`->bar()`), and you can switch to grouped bars (`->groupedBar()`), multi-series lines (`->line()`), the dark hero surface (`->areaHero()`), or a proportional ring chart (`->donut()`).

```php check="ChartWidget,subtitle,bar,groupedBar,line,areaHero,donut,span,WidgetSpan"
ChartWidget::make('revenue-chart', 'Daily revenue')
    ->subtitle('Paid orders in the store time zone')
    ->bar()
    ->span(WidgetSpan::Main);
```

### Donut chart, Table view, and CSV download (`donut`, `tableView`, `csvDownload`) {#donut-table-csv}

- `->donut()` draws a proportional ring from a single non-negative series (top `6` slices plus an aggregated `"Other"` slice, with absolute values and `%` on palette-independent hue tokens). Returning more than `1` series or any negative value fails that widget alone with `500`.
- `->tableView()` (off by default) adds a `Chart | Table` segmented toggle in the card header without refetching from the server (`donut` tables also include a `Share` column).
- `->csvDownload()` (off by default) adds a client-side `Download CSV` button with UTF-8 BOM and spreadsheet formula neutralization.

```php check="ChartWidget,donut,span,WidgetSpan,number,tableView,csvDownload"
ChartWidget::make('orders-by-status', 'Orders by status')
    ->donut()
    ->span(WidgetSpan::Side)
    ->number()
    ->tableView()
    ->csvDownload();
```

### Value formatting (`number`, `money`, `percent`, `currency`) {#format}

Choose how tooltips and axis ticks format values for the panel locale: `->number()`, `->money('VND')` (3-letter uppercase ISO 4217 code), or `->percent()`.

```php check="ChartWidget,money,yAxis,highlightLast,every"
ChartWidget::make('revenue-chart', 'Daily revenue')
    ->money('VND')
    ->yAxis(true)
    ->highlightLast(true)
    ->every(2);
```

### Y-axis, highlighted final bar, and label cadence (`yAxis`, `highlightLast`, `every`) {#axis-options}

- `->yAxis(true)` displays compact vertical axis ticks on bar charts.
- `->highlightLast(true)` emphasizes the final bar in brand color while muting earlier bars.
- `->every($n)` (`1..31`) renders an x-axis label every `$n` bars while always keeping the final label visible.

### Time-range selector (`ranges`, `defaultRange`) {#ranges}

Declare up to `6` selectable ranges with `ChartRange::make($key, $label)`. The renderer draws a `Segmented` control in the card header and re-fetches `GET {path}/_widgets/{id}?range=<key>` on selection. Boot checks reject more than `6` ranges, duplicate or invalid slugs, empty labels, or a `defaultRange` missing from `ranges`.

```php check="ChartWidget,ranges,ChartRange,defaultRange"
ChartWidget::make('revenue-chart', 'Daily revenue')
    ->ranges(
        ChartRange::make('7d', '7 days'),
        ChartRange::make('14d', '14 days'),
        ChartRange::make('30d', '30 days'),
    )
    ->defaultRange('14d');
```

### Data loading and authorization (`load`, `canView`, `ChartData`, `ChartSeries`) {#load-and-auth}

The `->load(..)` closure receives `WidgetContext` containing `$ctx->user`, `$ctx->timezone` (`CarbonTimeZone`), and the validated range key (`$ctx->range`). Returned `ChartData` and `ChartSeries` payloads are validated before JSON encoding:

- At most `366` labels and `8` series (`areaHero` allows at most `1` series).
- Every series must have the same length as labels.
- Every value must be finite (`NAN` or `INF` fails only that widget with an isolated `500`).

```php check="ChartWidget,canView,load,WidgetContext,ChartData,summary,delta,deltaTone,series,ChartSeries,color,Color"
ChartWidget::make('revenue-chart', 'Daily revenue')
    ->canView([OrderPolicy::class, 'viewAny'])
    ->load(static fn (WidgetContext $ctx): ChartData => ChartData::make(['14/12', '15/12'])
        ->summary('1.200.000 đ')
        ->delta('+14,2%')
        ->deltaTone(Color::Success)
        ->series(ChartSeries::make('Revenue', [600000, 600000])->color(Color::Success)));
```

> [!WARNING]
> Always restrict visibility with `->canView(..)` and query through `OrderResource::query($ctx->user)`. When grouping by day, compute local `00:00` boundaries with `$ctx->timezone` so late-night or post-midnight orders do not shift across UTC dates.

## Testing {#testing}

Call `$chart->data($ctx, '7d')` directly in unit tests to verify local-timezone daily bucketing and payload validation:

```php check="WidgetContext,data"
$ctx = new WidgetContext($user, new \Carbon\CarbonTimeZone('Asia/Ho_Chi_Minh'), '7d');
$payload = $chart->data($ctx, '7d');
```

:::cards
- widgets/dashboard-period | Dashboard period picker | Sync charts with the dashboard period while letting local `?range=` overrides win per card.
- widgets/stats-widget | StatsWidget | Pair KPI cards across the top row above your chart.
- widgets/table-widget | TableWidget | A latest-records table: give a wide table the whole row; pair only a narrow one (`WidgetSpan::Side`) with a chart (`WidgetSpan::Main`).
:::
