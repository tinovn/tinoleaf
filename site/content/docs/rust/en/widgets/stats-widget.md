---
title: StatsWidget
navTitle: StatsWidget
groupTitle: Widgets
description: Async KPI card row on the Rust dashboard with StatsWidget, Stat::money/number/percent, WidgetContext time zones, and trend chips.
order: 71
---

`StatsWidget::make(id)` renders a responsive KPI card grid (`KpiGrid`) computed asynchronously on `GET {path}/_widgets/{id}`. Each card runs an async closure receiving `WidgetContext<U>` (`user: Arc<U>` and `timezone: String`) and returning `laravel::Result<StatValue>`.

:::showcase widget-stats

## Usage {#usage}

{{snippet:dashboard-widgets}}

## Options {#options}

### `StatsWidget::make` {#make}

Creates a stats widget with a unique slug `id` (lowercase letters, digits, and `-`), validated at startup by `Panel::check`.

```rust check="StatsWidget,make"
StatsWidget::<User>::make("tong-quan")
```

### `title` and `span` {#title-and-span}

Sets the heading above the card grid and its dashboard width: `WidgetSpan::Full`, `WidgetSpan::Main` (two thirds), or `WidgetSpan::Side` (one third).

```rust check="StatsWidget,WidgetSpan,make,title,span,Full"
StatsWidget::<User>::make("tong-quan")
    .title("Monthly overview")
    .span(WidgetSpan::Full)
```

### `can_view` {#can-view}

Restricts who may view the widget in addition to `Panel::access`. Denied widgets are omitted from `_schema?page=` and answer `403` on `GET _widgets/{id}`.

```rust check="StatsWidget,make,can_view"
StatsWidget::<User>::make("tong-quan").can_view(OrderResource::can_view_any)
```

### `stat` and `Stat::number`, `Stat::money`, `Stat::percent` {#stat-constructors}

Appends KPI cards in declaration order: counts (`Stat::number`), minor-unit currency amounts defaulting to `"VND"` (`Stat::money`), or percentages (`Stat::percent`, where `2.5` formats as `2,5%` in Vietnamese and `2.5%` in English).

```rust check="StatsWidget,Stat,StatValue,make,stat,number,money,percent,new"
StatsWidget::<User>::make("tong-quan")
    .stat(Stat::money("Revenue", |_ctx| async { Ok(StatValue::new(128_400_000)) }))
    .stat(Stat::number("Orders", |_ctx| async { Ok(StatValue::new(342)) }))
    .stat(Stat::percent("Cancel rate", |_ctx| async { Ok(StatValue::new(1.8)) }))
```

### `Stat::currency` and `Stat::decimals` {#currency-and-decimals}

Overrides the ISO 4217 currency code on `Stat::money` and controls displayed decimal digits.

```rust check="Stat,StatValue,money,currency,decimals,new"
Stat::<User>::money("Export sales", |_ctx| async { Ok(StatValue::new(159_900)) })
    .currency("USD")
    .decimals(2)
```

### `Stat::icon`, `Stat::color`, `Stat::description` {#stat-appearance}

Configures the two-layer `Icon` tile, semantic `Color` accent, and default subtitle beneath the figure.

```rust check="Stat,StatValue,Icon,Color,money,icon,color,description,Coins,Success,new"
Stat::<User>::money("Revenue", |_ctx| async { Ok(StatValue::new(128_400_000)) })
    .icon(Icon::Coins)
    .color(Color::Success)
    .description("Compared to last month")
```

### `StatValue::new`, `trend`, `badge`, `description`, `sparkline` {#stat-value}

`StatValue::new` accepts finite numbers (`NaN` or `Infinity` causes that widget alone to answer `500` rather than emitting broken JSON). `.trend(f64)` adds a signed percent chip (`+12.1%` green, negative red, `0.0%` neutral; non-finite trends omit the chip); `.badge(label, Color)` takes precedence over `.trend(..)`; `.description(..)` overrides `Stat::description`; `.sparkline(points)` attaches `2..=60` finite trend points drawn inside the KPI card (fewer than `2` points are omitted; `> 60` points or `NaN`/`Inf` fails that widget alone with `500`).

```rust check="StatValue,Color,new,trend,badge,description,sparkline,Warning"
let growing = StatValue::new(128_400_000)
    .trend(12.1)
    .sparkline([12_500_000_i64, 18_400_000, 15_200_000, 22_100_000]);
let alert = StatValue::new(3)
    .badge("Low stock", Color::Warning)
    .description("Items below threshold");
```

> [!WARNING]
> Because `StatsWidget` runs custom async closures, it does **not** automatically wrap queries in any resource's `query(user)`. Always gate the widget with `.can_view(..)` and count through `MyResource::query(&ctx.user)` so restricted users never see totals outside their scope.

## Testing {#testing}

```rust check="get,acting_as,assert_ok,assert_status"
app.get("/admin/_widgets/tong-quan").acting_as(&admin).await.assert_ok();
app.get("/admin/_widgets/tong-quan").acting_as(&viewer).await.assert_status(403);
```

:::cards
- widgets/dashboard-period | Dashboard period picker | Read `ctx.period()` and use `StatValue::compare_previous(..)` for previous-period values.
- widgets/table-widget | TableWidget | Pair KPI cards with a `TableWidget` of recent scoped records.
- resources/scoping | Row scoping | How `R::query(&ctx.user)` scopes database queries across the panel.
:::
