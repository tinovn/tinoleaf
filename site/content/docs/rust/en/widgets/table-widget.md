---
title: TableWidget
navTitle: TableWidget
groupTitle: Widgets
description: Compact dashboard table displaying the 1 to 100 latest scoped records of a Rust Resource with TableWidget::latest, relationship titles, and a view-all link.
order: 72
---

`TableWidget::<R>::latest(id, limit)` renders a compact table of the newest `1` to `100` records (ordered by primary key descending) of resource `R` on the dashboard, loading rows automatically through `R::query(user)` and linking directly to the full resource list.

:::showcase widget-table

## Usage {#usage}

```rust check="TableWidget,WidgetSpan,TextColumn,MoneyColumn,DateColumn,latest,title,span,column,make,label,mono,relationship"
TableWidget::<OrderResource>::latest("don-moi", 5)
    .title("Latest orders")
    .span(WidgetSpan::Main)
    .column(TextColumn::make(Order::code).label("Order").mono())
    .column(TextColumn::make(Order::customer_id).label("Customer").relationship(Customer::name))
    .column(MoneyColumn::make(Order::total).label("Total"))
    .column(DateColumn::make(Order::placed_at).label("Placed at"))
```

## Options {#options}

### `TableWidget::latest` {#latest}

Creates a table widget for resource `R` (which must be registered on the same `Panel`), taking a unique slug `id` and a `limit` between `1` and `100` (enforced at boot by `Panel::check`).

```rust check="TableWidget,latest"
TableWidget::<OrderResource>::latest("don-moi", 5)
```

### `column` {#column}

Appends any typed column builder (`TextColumn`, `MoneyColumn`, `NumberColumn`, `BadgeColumn`, `ToggleColumn`, `DateColumn`), including `.relationship(..)` and `.description(..)`.

```rust check="TableWidget,TextColumn,MoneyColumn,latest,column,make"
TableWidget::<OrderResource>::latest("don-moi", 5)
    .column(TextColumn::make(Order::code))
    .column(MoneyColumn::make(Order::total))
```

### `title` and `span` {#title-and-span}

Configures the card heading and dashboard grid span (`WidgetSpan::Full`, `WidgetSpan::Main` two thirds, or `WidgetSpan::Side` one third).

```rust check="TableWidget,WidgetSpan,latest,title,span,Main"
TableWidget::<OrderResource>::latest("don-moi", 5)
    .title("Latest orders")
    .span(WidgetSpan::Main)
```

### `can_view` {#can-view}

Adds an optional visibility predicate on top of `R::can_view_any(user)`. Both predicates must return `true` for the widget to appear in `_schema?page=` and answer `GET _widgets/{id}`.

```rust check="TableWidget,latest,can_view"
TableWidget::<OrderResource>::latest("don-moi", 5).can_view(AdminPolicy::view_panel)
```

### `query` {#query}

Narrows the rows shown in the widget (for example, pending orders only). This callback always runs **after** `R::query(user)` and soft-delete live filtering, so it can only restrict the query and never bypass resource scoping; errors stay isolated to this widget's `500` response.

{{snippet:pending-orders-widget}}

## Testing {#testing}

```rust check="get,acting_as,assert_ok,assert_status"
app.get("/admin/_widgets/don-moi").acting_as(&admin).await.assert_ok();
app.get("/admin/_widgets/don-moi").acting_as(&viewer).await.assert_status(403);
```

:::cards
- widgets/stats-widget | StatsWidget | Build KPI metric cards with `StatsWidget` and `StatValue`.
- tables/text-column | TextColumn | Reference all typed column builders usable inside `TableWidget::column`.
:::
