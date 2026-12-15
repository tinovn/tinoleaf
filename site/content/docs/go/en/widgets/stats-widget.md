---
title: Stats widget
navTitle: Stats widget
description: Build KPI cards in Go with NewStatsWidget, StatMoney/StatNumber/StatPercent, WidgetContext time zones, trend chips, and scoped resource queries.
order: 71
---

`tinoleaf.NewStatsWidget[U](id)` renders a responsive row of KPI cards computed on `GET {path}/_widgets/{id}`.

## Building stats and `StatValue` {#building-stats}

Create cards with `tinoleaf.StatMoney`, `tinoleaf.StatNumber`, or `tinoleaf.StatPercent`. Each closure receives `tinoleaf.WidgetContext[U]` (embedding `context.Context` alongside `User *U` and `Timezone *time.Location`) and returns `(tinoleaf.StatValue, error)`:

{{go-snippet:dashboard-widgets}}

| Constructor / method | Purpose |
| --- | --- |
| `tinoleaf.StatNumber(label, fn)` | Integer or decimal count formatted in the panel locale |
| `tinoleaf.StatMoney(label, fn)` | Minor-unit currency amount (`"VND"` by default; customize with `.Currency("USD").Decimals(2)`) |
| `tinoleaf.StatPercent(label, fn)` | Percentage (`2.5` formats as `2,5%` in Vietnamese, `2.5%` in English) |
| `.Icon(schema.Icon)`, `.Color(schema.Color)` | Two-layer icon tile and semantic accent color |
| `tinoleaf.Value(val).Trend(float64)` | Adds a signed percent-change chip (`+12,1%` green when positive, red when negative, neutral at `0.0%`; `NaN`/`Inf` trends omit the chip) |
| `.Badge(label, schema.Color)` | Explicit status chip (such as `"Cần nhập"`), taking precedence over `.Trend(..)` |
| `.Description("...")` | Subtitle line beneath the figure (`StatValue.Description` overrides `Stat.Description`) |

## Scoping numbers and handling zero denominators {#scoping-and-nan}

> [!WARNING]
> `NewStatsWidget` runs your own Go closures, so it does **not** automatically wrap queries in any resource's `Query(ctx, user)`. Always restrict the widget with `.CanView(..)` and compute totals through `resource.Query(ctx, ctx.User)` so restricted users never see counts from out-of-scope records.

If `tinoleaf.Value` receives `math.NaN()` or `math.Inf`, Tinoleaf marks the value non-finite and returns `500` for that widget rather than marshaling invalid JSON. Check `if before > 0` before dividing to compute trends.

:::cards
- widgets/table-widget | Table widget | Pair KPI cards with a `NewTableWidget` of recent records.
- resources/scoping | Row scoping | Review how `Resource.Query(ctx, user)` scopes database queries across the panel.
:::
