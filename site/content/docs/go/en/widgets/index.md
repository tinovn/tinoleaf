---
title: Dashboards and widgets
navTitle: Overview
sectionTitle: Dashboards and widgets
description: Populate the Go panel dashboard with KPI stat cards and latest-record tables, each independently authorized and fault-isolated.
order: 70
---

The panel dashboard at `{path}` renders the widgets registered on `Panel.Widget(..)` in declaration order. Version `go/v0.1.0` provides two widget constructors: `tinoleaf.NewStatsWidget` (KPI cards) and `tinoleaf.NewTableWidget` (latest records of a resource).

:::preview stats

## Widget component library {#component-library}

:::gallery widgets

{{go-snippet:dashboard-widgets}}

## Layout spans, permissions, and error isolation {#spans-and-isolation}

- **Layout width (`schema.WidgetSpan`):** call `.Span(schema.WidgetSpanFull)` (entire row), `schema.WidgetSpanMain` (two-thirds column), or `schema.WidgetSpanSide` (one-third column) on either widget builder.
- **Per-widget visibility (`CanView`):** `_schema?page=` omits widgets denied by `CanView`, and `GET {path}/_widgets/{id}` runs the exact same `auth.Ability[U]` check (`403`).
- **Independent fault isolation:** each widget loads through its own `GET {path}/_widgets/{id}` request. If one widget returns an error, Tinoleaf reports it once (with the widget ID) and returns a generic `500` without leaking SQL details or breaking sibling widgets.

> [!NOTE]
> Dashboard widget queries execute live on each dashboard load in `go/v0.1.0`; chart widgets and widget query caching are on the roadmap.

:::cards
- widgets/stats-widget | Stats widget | Compute money, number, and percentage KPIs with trends, badges, and time-zone periods.
- widgets/table-widget | Table widget | Display the 1–100 latest scoped records of any resource on the dashboard.
:::
