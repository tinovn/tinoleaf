---
title: Dashboards and widgets
navTitle: Overview
sectionTitle: Dashboards and widgets
description: Populate the panel dashboard with async KPI stat cards, time-series charts, and latest-record tables in Rust, each independently authorized and fault-isolated.
order: 70
---

The panel dashboard at `{path}` displays the widgets registered on `Panel::widget(..)` in declaration order. Tinoleaf provides three widget builders: `StatsWidget` (KPI cards), `ChartWidget` (stacked bar, grouped bar, line, and hero area charts on `tino-ui`), and `TableWidget` (latest records of a resource).

:::preview stats

## Widget component library {#component-library}

:::gallery widgets

{{snippet:dashboard-widgets}}

## Layout spans, permissions, and error isolation {#spans-and-isolation}

- **Layout width (`WidgetSpan`):** call `.span(WidgetSpan::Full)` (entire row), `WidgetSpan::Main` (two-thirds column), or `WidgetSpan::Side` (one-third column) on any widget builder. Pairing a `ChartWidget` (`Main`) with a `TableWidget` (`Side`) places them side by side on wide screens and stacks cleanly on mobile.
- **Per-widget visibility (`can_view`):** `_schema?page=` omits widgets the signed-in user is not allowed to see, and `GET {path}/_widgets/{id}` enforces the exact same check (`403`).
- **Independent fault isolation:** the renderer fetches each widget in its own `GET {path}/_widgets/{id}` request. If one widget returns an internal error, Tinoleaf reports the underlying error (with the widget ID) once through `laravel::report` and answers a generic `500` without leaking SQL details or breaking other widgets on the dashboard.

> [!NOTE]
> Dashboard widget queries execute live on each dashboard load or `ChartWidget` range switch; widget query caching is on the roadmap.

:::cards
- widgets/stats-widget | Stats widget | Compute money, number, and percentage KPIs with trends, badges, and time-zone periods.
- widgets/chart-widget | Chart widget | Render stacked bar, grouped bar, line, and hero area charts on `tino-ui` with time-range switching.
- widgets/table-widget | Table widget | Display the 1–100 latest scoped records of any resource on the dashboard.
- widgets/dashboard-period | Dashboard period picker | Page-level Today, 7-day, 30-day, quarter, or custom date ranges with previous-period comparison.
:::
