---
title: Stats widget
navTitle: Stats widget
description: Build async KPI cards in Rust with StatsWidget, Stat::money/number/percent, WidgetContext time zones, trend chips, and scoped resource queries.
order: 71
---

`StatsWidget::make(id)` renders a responsive row of KPI cards computed asynchronously on `GET {path}/_widgets/{id}`.

## Building stats and `StatValue` {#building-stats}

Create cards with `Stat::money`, `Stat::number`, or `Stat::percent`. Each closure receives `WidgetContext<U>` (`user: Arc<U>` and `timezone: String`, the panel's IANA time zone) and returns `laravel::Result<StatValue>`:

{{snippet:dashboard-widgets}}

| Builder / method | Purpose |
| --- | --- |
| `Stat::number(label, fn)` | Integer or decimal count formatted in the panel locale |
| `Stat::money(label, fn)` | Minor-unit currency amount (`"VND"` by default; customize with `.currency("USD").decimals(2)`) |
| `Stat::percent(label, fn)` | Percentage (`2.5` formats as `2,5%` in Vietnamese, `2.5%` in English) |
| `.icon(Icon)`, `.color(Color)` | Two-layer `Icon` tile and semantic accent color |
| `StatValue::new(val).trend(f64)` | Adds a signed percent-change chip (`+12,1%` green when positive, red when negative, neutral at `0.0%`; non-finite trends omit the chip) |
| `.badge(label, Color)` | Explicit status chip (such as `"Cần nhập"`), taking precedence over `.trend(..)` |
| `.description("...")` | Subtitle line beneath the figure (`StatValue::description` overrides `Stat::description`) |

## Scoping numbers and handling zero denominators {#scoping-and-nan}

> [!WARNING]
> Because `StatsWidget` runs custom async closures, it does **not** automatically wrap queries in any resource's `query(user)`. Always gate the widget with `.can_view(..)` and compute counts through `MyResource::query(&context.user)` so restricted users never see totals from records outside their scope.

If `StatValue::new` receives `NaN` or `Infinity` (for example dividing `0.0 / 0.0` on an empty database), Tinoleaf rejects the non-finite value and answers `500` for that widget rather than emitting invalid JSON. Guard divisions by checking `if before > 0.0` before computing trends.

:::cards
- widgets/table-widget | Table widget | Pair KPI cards with a `TableWidget` of recent records.
- resources/scoping | Row scoping | Review how `R::query(user)` scopes database queries across the panel.
:::
