---
title: TableWidget
navTitle: TableWidget
groupTitle: Widgets
description: Compact dashboard table displaying the 1 to 100 latest scoped records of a PHP Resource with TableWidget, relationship titles, and a view-all link.
order: 72
---

`TableWidget::make($id, $resourceClass, $limit, $columns)` renders a compact table of the newest `1` to `100` records (ordered by primary key descending) of a resource on the dashboard, loading rows automatically through `Resource::query($user)` and linking directly to the full resource list.

:::showcase widget-table

## Usage {#usage}

```php check="TableWidget,TextColumn,MoneyColumn,DateColumn,WidgetSpan,title,span,label,mono,relationship"
TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code')->label('Order')->mono(),
    TextColumn::make('customer_id')->label('Customer')->relationship(Customer::class, 'name'),
    MoneyColumn::make('total')->label('Total'),
    DateColumn::make('placed_at')->label('Placed at'),
])->title('Latest orders')->span(WidgetSpan::Main);
```

## Options {#options}

### `TableWidget::make` {#make}

Creates a table widget bound to a `Resource` class registered on the same `Panel`, taking a unique slug `$id`, a `$limit` between `1` and `100`, and an optional `fn (): array` columns closure (or chained `->column(..)` / `->columns([...])` calls returning at least one column, verified at startup by `Panel::check()`).

```php check="TableWidget,TextColumn,MoneyColumn"
TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code'),
    MoneyColumn::make('total'),
]);
```

### `title` and `span` {#title-and-span}

Configures the card heading and dashboard grid span (`WidgetSpan::Full`, `WidgetSpan::Main` two thirds, or `WidgetSpan::Side` one third).

```php check="TableWidget,TextColumn,title,span,WidgetSpan"
TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code'),
])->title('Latest orders')->span(WidgetSpan::Main);
```

### `canView` {#can-view}

Adds an optional visibility callback on top of `Panel::access` and the target resource's `Policy::viewAny`. Both checks must allow the user for the widget to appear in `_schema?page=` and answer `GET _widgets/{id}`.

```php check="TableWidget,TextColumn,canView"
TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code'),
])->canView([AdminPanelPolicy::class, 'viewPanel']);
```

### `query` {#query}

Narrows the rows shown in the widget (for example, pending orders only). The closure always runs **after** `Resource::query($user)` and soft-delete live filtering, and is wrapped inside a parenthesized `where(fn (Builder $q) => ...)` group so even `orWhere` clauses cannot escape resource scoping; errors stay isolated to this widget's `500` response.

```php file="php/examples/shop/app/Tinoleaf/Admin/Widgets/DashboardWidgets.php" check="TableWidget,TextColumn,MoneyColumn,DateColumn,title,span,query,WidgetSpan,label,mono,relationship,limit"
use App\Models\Customer;
use App\Tinoleaf\Admin\Resources\OrderResource;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Widgets\TableWidget;

TableWidget::make('don-cho-xac-nhan', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code')->label('Order')->mono(),
    TextColumn::make('customer_id')->label('Customer')->relationship(Customer::class, 'name'),
    TextColumn::make('note')->label('Note')->limit(40),
    MoneyColumn::make('total')->label('Total'),
    DateColumn::make('placed_at')->label('Placed at'),
])
    ->title('Pending orders')
    ->span(WidgetSpan::Full)
    ->query(static fn (Builder $query, Authenticatable $user): Builder => $query->where('status', 'new'));
```

## Testing {#testing}

```php check="Json,TableWidgetData"
$response = $this->actingAs($admin)->getJson('/admin/_widgets/don-moi')->assertOk();
$payload = Json::decode(TableWidgetData::class, $response->getContent());

$this->actingAs($viewer)->getJson('/admin/_widgets/don-moi')->assertForbidden();
```

:::cards
- widgets/stats-widget | StatsWidget | Build KPI metric cards with `StatsWidget` and `StatValue::of`.
- tables/text-column | TextColumn | Reference all PHP column builders usable inside `TableWidget`.
:::
