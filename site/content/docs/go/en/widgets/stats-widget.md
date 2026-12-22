---
title: StatsWidget
navTitle: StatsWidget
groupTitle: Widgets
description: KPI card row on the Go dashboard with NewStatsWidget, StatMoney/StatNumber/StatPercent, WidgetContext time zones, and trend chips.
order: 71
---

`tinoleaf.NewStatsWidget[U](id)` renders a responsive KPI card grid (`KpiGrid`) computed on `GET {path}/_widgets/{id}`. Each card runs a callback receiving `tinoleaf.WidgetContext[U]` (embedding `context.Context` alongside `User *U` and `Timezone *time.Location`) and returning `(tinoleaf.StatValue, error)`.

:::showcase widget-stats

## Usage {#usage}

{{go-snippet:dashboard-widgets}}

## Options {#options}

### `NewStatsWidget` {#new-stats-widget}

Creates a stats widget with a unique slug `id` (lowercase letters, digits, and `-`), validated at startup by `tinoleaf.New`.

```go check="NewStatsWidget"
tinoleaf.NewStatsWidget[models.User]("tong-quan")
```

### `Title` and `Span` {#title-and-span}

Sets the heading above the card grid and its dashboard width: `schema.WidgetSpanFull`, `schema.WidgetSpanMain` (two thirds), or `schema.WidgetSpanSide` (one third).

```go check="NewStatsWidget,Title,Span,WidgetSpanFull"
tinoleaf.NewStatsWidget[models.User]("tong-quan").
	Title("Monthly overview").
	Span(schema.WidgetSpanFull)
```

### `CanView` {#can-view}

Restricts who may view the widget via an `auth.Ability[U]` in addition to `Panel.Access`. Denied widgets are omitted from `_schema?page=` and answer `403` on `GET _widgets/{id}`.

```go check="NewStatsWidget,CanView"
tinoleaf.NewStatsWidget[models.User]("tong-quan").CanView(orderResource.CanViewAny)
```

### `Stat` and `StatNumber`, `StatMoney`, `StatPercent` {#stat-constructors}

Appends KPI cards in declaration order: counts (`tinoleaf.StatNumber`), minor-unit currency amounts defaulting to `"VND"` (`tinoleaf.StatMoney`), or percentages (`tinoleaf.StatPercent`, where `2.5` formats as `2,5%` in Vietnamese and `2.5%` in English).

```go check="NewStatsWidget,Stat,StatMoney,StatNumber,StatPercent,WidgetContext,StatValue,Value"
tinoleaf.NewStatsWidget[models.User]("tong-quan").
	Stat(tinoleaf.StatMoney("Revenue", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
		return tinoleaf.Value(128400000), nil
	})).
	Stat(tinoleaf.StatNumber("Orders", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
		return tinoleaf.Value(342), nil
	})).
	Stat(tinoleaf.StatPercent("Cancel rate", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
		return tinoleaf.Value(1.8), nil
	}))
```

### `Stat.Currency` and `Stat.Decimals` {#currency-and-decimals}

Overrides the ISO 4217 currency code on `StatMoney` and controls displayed decimal digits.

```go check="StatMoney,Currency,Decimals,WidgetContext,StatValue,Value"
tinoleaf.StatMoney("Export sales", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
	return tinoleaf.Value(159900), nil
}).Currency("USD").Decimals(2)
```

### `Stat.Icon`, `Stat.Color`, `Stat.Description` {#stat-appearance}

Configures the two-layer `schema.Icon` tile, semantic `schema.Color` accent, and default subtitle beneath the figure.

```go check="StatMoney,Icon,Color,Description,IconCoins,ColorSuccess,WidgetContext,StatValue,Value"
tinoleaf.StatMoney("Revenue", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
	return tinoleaf.Value(128400000), nil
}).Icon(schema.IconCoins).Color(schema.ColorSuccess).Description("Compared to last month")
```

### `tinoleaf.Value`, `Trend`, `Badge`, `Description`, `Sparkline` {#stat-value}

`tinoleaf.Value` accepts finite numbers (`NaN` or `Inf` causes that widget alone to answer `500`). `.Trend(float64)` adds a signed percent chip (`+12.1%` green, negative red, `0.0%` neutral; `NaN`/`Inf` trends omit the chip); `.Badge(label, schema.Color)` takes precedence over `.Trend(..)`; `.Description(..)` overrides `Stat.Description`; `.Sparkline(points)` attaches `2..=60` finite trend points drawn inside the KPI card (fewer than `2` points are omitted; `> 60` points or `NaN`/`Inf` fails that widget alone with `500`).

```go check="Value,Trend,Badge,Description,Sparkline,ColorWarning"
growing := tinoleaf.Value(128400000).Trend(12.1).Sparkline([]float64{12500000, 18400000, 15200000, 22100000})
alert := tinoleaf.Value(3).Badge("Low stock", schema.ColorWarning).Description("Items below threshold")
```

> [!WARNING]
> Because `NewStatsWidget` runs custom Go callbacks, it does **not** automatically wrap queries in any resource's `Query(ctx, user)`. Always restrict the widget with `.CanView(..)` and count through `resource.Query(ctx, ctx.User)` so restricted users never see totals outside their scope.

## Testing {#testing}

```go check="ActingAs,Get,AssertOK,AssertForbidden"
client.ActingAs(adminUser).Get("/admin/_widgets/tong-quan").AssertOK()
client.ActingAs(viewerUser).Get("/admin/_widgets/tong-quan").AssertForbidden()
```

:::cards
- widgets/dashboard-period | Dashboard period picker | Read `tinoleaf.PeriodFromContext(ctx)` and use `ComparePrevious(..)` for previous-period values.
- widgets/table-widget | TableWidget | Pair KPI cards with a `NewTableWidget` of recent scoped records.
- resources/scoping | Row scoping | How `Resource.Query(ctx, ctx.User)` scopes database queries across the panel.
:::
