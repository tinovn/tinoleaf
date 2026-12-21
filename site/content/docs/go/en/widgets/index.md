---
title: Dashboards and widgets
navTitle: Overview
sectionTitle: Dashboards and widgets
description: Populate the Go panel dashboard with KPI stat cards, time-series charts, and latest-record tables, each independently authorized and fault-isolated.
order: 70
---

The panel dashboard at `{path}` renders the widgets registered on `Panel.Widget(..)` in declaration order. Tinoleaf Go provides three widget constructors: `tinoleaf.NewStatsWidget` (KPI cards), `tinoleaf.NewChartWidget` (stacked bar, grouped bar, line, and hero area charts on `tino-ui`), and `tinoleaf.NewTableWidget` (latest records of a resource).

:::preview stats

## Widget component library {#component-library}

:::gallery widgets

{{go-snippet:dashboard-widgets}}

## Layout spans, permissions, and error isolation {#spans-and-isolation}

- **Layout width (`schema.WidgetSpan`):** call `.Span(schema.WidgetSpanFull)` (entire row), `schema.WidgetSpanMain` (two-thirds column), or `schema.WidgetSpanSide` (one-third column) on any widget builder. Pairing `NewChartWidget` (`Main`) with `NewTableWidget` (`Side`) places them side by side on wide screens and stacks cleanly on mobile.
- **Per-widget visibility (`CanView`):** `_schema?page=` omits widgets denied by `CanView`, and `GET {path}/_widgets/{id}` runs the exact same `auth.Ability[U]` check (`403`).
- **Independent fault isolation:** each widget loads through its own `GET {path}/_widgets/{id}` request. If one widget returns an error, Tinoleaf reports it once (with the widget ID) and returns a generic `500` without leaking SQL details or breaking sibling widgets.

> [!NOTE]
> Dashboard widget queries execute live on each dashboard load or `NewChartWidget` range switch; widget query caching is on the roadmap.

:::cards
- widgets/stats-widget | Stats widget | Compute money, number, and percentage KPIs with trends, badges, and time-zone periods.
- widgets/chart-widget | Chart widget | Render stacked bar, grouped bar, line, and hero area charts on `tino-ui` with time-range switching.
- widgets/table-widget | Table widget | Display the 1–100 latest scoped records of any resource on the dashboard.
- widgets/dashboard-period | Dashboard period picker | Page-level Today, 7-day, 30-day, quarter, or custom date ranges with previous-period comparison.
:::
