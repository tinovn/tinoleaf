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

```php file="php/examples/shop/app/Tinoleaf/Admin/Widgets/DashboardWidgets.php" check="StatsWidget,Stat,StatValue,TableWidget,WidgetContext,TextColumn,MoneyColumn,DateColumn,WidgetSpan,Icon,Color"
use App\Models\Customer;
use App\Policies\CustomerPolicy;
use App\Policies\OrderPolicy;
use App\Policies\ProductPolicy;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;
use Tinoleaf\Widgets\TableWidget;
use Tinoleaf\Widgets\WidgetContext;

StatsWidget::make('so-lieu')
    ->span(WidgetSpan::Full)
    ->canView(static fn (Authenticatable $user): bool =>
        app(OrderPolicy::class)->viewAny($user)
        && app(CustomerPolicy::class)->viewAny($user)
        && app(ProductPolicy::class)->viewAny($user)
    )
    ->stat(
        Stat::money('Monthly revenue', static fn (WidgetContext $ctx): StatValue =>
            StatValue::of((int) OrderResource::query($ctx->user)->sum('total'))
                ->description('compared to last month')
        )->icon(Icon::Coins)->color(Color::Success)
    )
    ->stat(
        Stat::number('Orders', static fn (WidgetContext $ctx): StatValue =>
            StatValue::of(OrderResource::query($ctx->user)->count())
        )->icon(Icon::Clipboard)->color(Color::Info)
    )
    ->stat(
        Stat::number('Low stock', static function (WidgetContext $ctx): StatValue {
            $low = ProductResource::query($ctx->user)->where('stock', '<', 10)->count();
            $value = StatValue::of($low);

            return $low > 0 ? $value->badge('Restock', Color::Warning) : $value;
        })->icon(Icon::Cube)->color(Color::Warning)
    );

TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code')->label('Order')->mono(),
    TextColumn::make('customer_id')->label('Customer')->relationship(Customer::class, 'name'),
    MoneyColumn::make('total')->label('Total'),
    DateColumn::make('placed_at')->label('Placed at'),
])->title('Latest orders')->span(WidgetSpan::Full);
```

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
:::
