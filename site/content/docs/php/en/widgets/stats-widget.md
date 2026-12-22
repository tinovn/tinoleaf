---
title: StatsWidget
navTitle: StatsWidget
groupTitle: Widgets
description: KPI card row on the PHP dashboard with StatsWidget, Stat::money/number/percent, WidgetContext time zones, and trend chips.
order: 71
---

`StatsWidget::make($id)` renders a responsive KPI card grid (`KpiGrid`) computed on `GET {path}/_widgets/{id}`. Each card runs a closure receiving `WidgetContext` (`$ctx->user` and `$ctx->timezone` as `CarbonTimeZone`) and returning a `StatValue`.

:::showcase widget-stats

## Usage {#usage}

{{php-snippet:dashboard-widgets}}

## Options {#options}

### `StatsWidget::make` {#make}

Creates a stats widget with a unique slug `$id` (lowercase letters, digits, and `-`), validated at startup by `Panel::check()`.

```php check="StatsWidget"
StatsWidget::make('tong-quan');
```

### `title` and `span` {#title-and-span}

Sets the heading above the card grid and its dashboard width: `WidgetSpan::Full`, `WidgetSpan::Main` (two thirds), or `WidgetSpan::Side` (one third).

```php check="StatsWidget,title,span,WidgetSpan"
StatsWidget::make('tong-quan')
    ->title('Monthly overview')
    ->span(WidgetSpan::Full);
```

### `canView` {#can-view}

Restricts who may view the widget via a `fn (Authenticatable $user): bool` closure or `[Policy::class, 'method']` callable in addition to `Panel::access`. Denied widgets are omitted from `_schema?page=` and answer `403` on `GET _widgets/{id}`.

```php check="StatsWidget,canView"
StatsWidget::make('tong-quan')->canView([OrderPolicy::class, 'viewAny']);
```

### `stat`, `stats`, and `Stat::number`, `Stat::money`, `Stat::percent` {#stat-constructors}

Appends KPI cards with `->stat(..)` (or a list with `->stats([...])`) in declaration order: counts (`Stat::number`), minor-unit currency amounts defaulting to `'VND'` (`Stat::money`), or percentages (`Stat::percent`, where `2.5` formats as `2,5%` in Vietnamese and `2.5%` in English).

```php check="StatsWidget,stat,Stat,number,money,percent,WidgetContext,StatValue,of"
StatsWidget::make('tong-quan')
    ->stat(Stat::money('Revenue', static fn (WidgetContext $ctx): StatValue => StatValue::of(128400000)))
    ->stat(Stat::number('Orders', static fn (WidgetContext $ctx): StatValue => StatValue::of(342)))
    ->stat(Stat::percent('Cancel rate', static fn (WidgetContext $ctx): StatValue => StatValue::of(1.8)));
```

### `Stat::currency` and `Stat::decimals` {#currency-and-decimals}

Overrides the ISO 4217 currency code on `Stat::money` and controls displayed decimal digits.

```php check="Stat,money,currency,decimals,WidgetContext,StatValue,of"
Stat::money('Export sales', static fn (WidgetContext $ctx): StatValue => StatValue::of(159900))
    ->currency('USD')
    ->decimals(2);
```

### `Stat::icon`, `Stat::color`, `Stat::description` {#stat-appearance}

Configures the two-layer `Icon` tile, semantic `Color` accent, and default subtitle beneath the figure.

```php check="Stat,money,icon,color,description,Icon,Color,WidgetContext,StatValue,of"
Stat::money('Revenue', static fn (WidgetContext $ctx): StatValue => StatValue::of(128400000))
    ->icon(Icon::Coins)
    ->color(Color::Success)
    ->description('Compared to last month');
```

### `StatValue::of`, `trend`, `badge`, `description`, `sparkline` {#stat-value}

`StatValue::of` accepts finite numbers (`NAN` or `INF` causes that widget alone to answer `500`). `->trend(float)` adds a signed percent chip (`+12.1%` green, negative red, `0.0%` neutral; `NAN`/`INF` trends omit the chip); `->badge($label, Color)` takes precedence over `->trend(..)`; `->description(..)` overrides `Stat::description`; `->sparkline($points)` attaches `2..60` finite trend points drawn inside the KPI card (fewer than `2` points are omitted; `> 60` points or `NAN`/`INF` fails that widget alone with `500`).

```php check="StatValue,of,trend,badge,description,sparkline,Color"
$growing = StatValue::of(128400000)->trend(12.1)->sparkline([12500000, 18400000, 15200000, 22100000]);
$alert = StatValue::of(3)->badge('Low stock', Color::Warning)->description('Items below threshold');
```

> [!WARNING]
> Because `StatsWidget` runs custom PHP closures, it does **not** automatically wrap queries in any resource's `query($user)`. Always restrict the widget with `->canView(..)` and count through `OrderResource::query($ctx->user)` so restricted users never see totals outside their scope.

## Testing {#testing}

```php check="Json,StatsData"
$response = $this->actingAs($admin)->getJson('/admin/_widgets/tong-quan')->assertOk();
$payload = Json::decode(StatsData::class, $response->getContent());

$this->actingAs($viewer)->getJson('/admin/_widgets/tong-quan')->assertForbidden();
```

:::cards
- widgets/dashboard-period | Dashboard period picker | Read `$ctx->period` and use `comparePrevious(..)` for previous-period values.
- widgets/table-widget | TableWidget | Pair KPI cards with a `TableWidget` of recent scoped records.
- resources/scoping | Row scoping | How `Resource::query($user)` scopes database queries across the panel.
:::
