---
title: Dashboards and widgets
navTitle: Overview
sectionTitle: Dashboards and widgets
description: Populate the PHP panel dashboard with KPI stat cards, time-series charts, and latest-record tables, each independently authorized and fault-isolated.
order: 70
---

The panel dashboard at `{path}` renders the widgets registered via `Panel::widget(..)` or `Panel::widgets(..)` in declaration order. Tinoleaf PHP provides three widget builders in the `Tinoleaf\Widgets` namespace: `StatsWidget::make` (KPI cards), `ChartWidget::make` (stacked bar, grouped bar, line, and hero area charts on `tino-ui`), and `TableWidget::make` (latest records of a resource).

:::preview stats

## Widget component library {#component-library}

:::gallery widgets

{{php-snippet:dashboard-widgets}}

## Layout spans, permissions, and error isolation {#spans-and-isolation}

- **Layout width (`WidgetSpan`):** call `->span(WidgetSpan::Full)` (entire row), `WidgetSpan::Main` (two-thirds column), or `WidgetSpan::Side` (one-third column) on any widget builder. Pairing `ChartWidget` (`Main`) with `TableWidget` (`Side`) places them side by side on wide screens and stacks cleanly on mobile.
- **Per-widget visibility (`canView`):** `_schema?page=` omits widgets denied by `canView`, and `GET {path}/_widgets/{id}` runs the exact same closure or `[Policy::class, 'method']` check (`403`).
- **Independent fault isolation:** each widget loads through its own `GET {path}/_widgets/{id}` request. If one widget throws an exception, Tinoleaf reports it once (with the widget ID) and returns a generic `500` without leaking SQL details or breaking sibling widgets.

> [!NOTE]
> Dashboard widget queries execute live on each dashboard load or `ChartWidget` range switch; widget query caching is on the roadmap.

:::cards
- widgets/stats-widget | Stats widget | Compute money, number, and percentage KPIs with trends, badges, and time-zone periods.
- widgets/chart-widget | Chart widget | Render stacked bar, grouped bar, line, and hero area charts on `tino-ui` with time-range switching.
- widgets/table-widget | Table widget | Display the 1–100 latest scoped records of any resource on the dashboard.
- widgets/dashboard-period | Dashboard period picker | Page-level Today, 7-day, 30-day, quarter, or custom date ranges with previous-period comparison.
:::
