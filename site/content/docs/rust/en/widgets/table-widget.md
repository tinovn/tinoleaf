---
title: Table widget
navTitle: Table widget
description: Show the 1 to 100 latest scoped records of a Rust Resource on the dashboard with TableWidget::latest, relationship titles, and a view-all link.
order: 72
---

`TableWidget::<R>::latest(id, limit)` renders a compact table of the newest `1` to `100` records (ordered by primary key descending) of resource `R`, complete with a link to the full resource list.

## Declaring a `TableWidget` {#declaring-table-widget}

```rust check="TableWidget,WidgetSpan,TextColumn,MoneyColumn,DateColumn,latest,title,span,column"
TableWidget::<OrderResource>::latest("don-moi", 5)
    .title("Đơn mới nhất")
    .span(WidgetSpan::Main)
    .column(TextColumn::make(Order::code).label("Đơn").mono())
    .column(TextColumn::make(Order::customer_id).label("Khách").relationship(Customer::name))
    .column(MoneyColumn::make(Order::total).label("Tổng"))
    .column(DateColumn::make(Order::placed_at).label("Lúc đặt"))
```

## Automatic scoping, authorization, and boot checks {#scoping-and-checks}

- **Shared row projection and scoping:** `TableWidget::<R>` loads rows through `R::query(user)` and reuses the exact same row projection pipeline as `GET _rows/{resource}`, including per-row `_can` flags and scoped `belongs_to` relationship titles.
- **Automatic `can_view_any` gate:** a `TableWidget::<R>` is shown only when both the widget's optional `.can_view(..)` predicate and `R::can_view_any(user)` return `true`.
- **Startup validation (`Panel::check`):** verifies that `id` is a unique valid slug, `limit` is between `1` and `100`, resource `R` is registered in the same panel, and any `.relationship(..)` column on the widget has its target resource registered in the panel.

:::cards
- widgets/stats-widget | Stats widget | Build KPI metric cards with `StatsWidget` and `StatValue`.
- tables/columns | Columns | Reference all column builders usable inside `TableWidget::column`.
:::
