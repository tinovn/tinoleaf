---
title: Table widget
navTitle: Table widget
description: Show the 1 to 100 latest scoped records of a Go Resource on the dashboard with NewTableWidget, relationship titles, and a view-all link.
order: 72
---

`tinoleaf.NewTableWidget(id, resource, limit, columnsFn)` renders a compact table of the newest `1` to `100` records (ordered by primary key descending) of `resource`, complete with a link to the full resource list.

## Declaring a `TableWidget` {#declaring-table-widget}

```go check="NewTableWidget,NewTextColumn,NewMoneyColumn,NewDateColumn,WidgetSpanMain,Title,Span,Relationship"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{
		tinoleaf.NewTextColumn(&o.Code).Label("Đơn").Mono(),
		tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách").Relationship(func(c *models.Customer) *string { return &c.Name }),
		tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng"),
		tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt"),
	}
}).Title("Đơn mới nhất").Span(schema.WidgetSpanMain)
```

## Automatic scoping, authorization, and boot checks {#scoping-and-checks}

- **Shared row projection and scoping:** `TableWidget` queries `resource.Query(ctx, ctx.User)` and uses the exact same projection pipeline as `GET _rows/{resource}`, including per-row `_can` flags and scoped `belongs_to` relationship titles.
- **Automatic `CanViewAny` gate:** a `TableWidget` is visible only when both the widget's optional `.CanView(..)` ability and `resource.CanViewAny` allow the user.
- **Startup validation:** `tinoleaf.New` verifies that `id` is a unique valid slug, `limit` is `1..100`, `columnsFn` returns at least one column, `resource` is registered on the exact same `Panel` instance, and every `.Relationship(..)` column points to a model with a registered resource.

:::cards
- widgets/stats-widget | Stats widget | Build KPI metric cards with `NewStatsWidget` and `tinoleaf.Value`.
- tables/columns | Columns | Reference all Go column constructors usable inside `NewTableWidget`.
:::
