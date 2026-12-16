---
title: TableWidget
navTitle: TableWidget
groupTitle: Widgets
description: Compact dashboard table displaying the 1 to 100 latest scoped records of a Go Resource with NewTableWidget, relationship titles, and a view-all link.
order: 72
---

`tinoleaf.NewTableWidget(id, resource, limit, columnsFn)` renders a compact table of the newest `1` to `100` records (ordered by primary key descending) of `resource` on the dashboard, loading rows automatically through `resource.Query(ctx, ctx.User)` and linking directly to the full resource list.

:::showcase widget-table

## Usage {#usage}

```go check="NewTableWidget,NewTextColumn,NewMoneyColumn,NewDateColumn,WidgetSpanMain,Title,Span,Label,Mono,Relationship"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{
		tinoleaf.NewTextColumn(&o.Code).Label("Order").Mono(),
		tinoleaf.NewTextColumn(&o.CustomerID).Label("Customer").Relationship(func(c *models.Customer) *string { return &c.Name }),
		tinoleaf.NewMoneyColumn(&o.Total).Label("Total"),
		tinoleaf.NewDateColumn(&o.PlacedAt).Label("Placed at"),
	}
}).Title("Latest orders").Span(schema.WidgetSpanMain)
```

## Options {#options}

### `NewTableWidget` {#new-table-widget}

Creates a table widget bound to a `*Resource[M, U]` instance registered on the same `Panel`, taking a unique slug `id`, a `limit` between `1` and `100`, and a `func(p *M) []tinoleaf.Column` builder returning at least one column (verified at startup by `tinoleaf.New`).

```go check="NewTableWidget,NewTextColumn,NewMoneyColumn"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{
		tinoleaf.NewTextColumn(&o.Code),
		tinoleaf.NewMoneyColumn(&o.Total),
	}
})
```

### `Title` and `Span` {#title-and-span}

Configures the card heading and dashboard grid span (`schema.WidgetSpanFull`, `schema.WidgetSpanMain` two thirds, or `schema.WidgetSpanSide` one third).

```go check="NewTableWidget,NewTextColumn,Title,Span,WidgetSpanMain"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{tinoleaf.NewTextColumn(&o.Code)}
}).Title("Latest orders").Span(schema.WidgetSpanMain)
```

### `CanView` {#can-view}

Adds an optional `auth.Ability[U]` check on top of `resource.CanViewAny`. Both abilities must allow the user for the widget to appear in `_schema?page=` and answer `GET _widgets/{id}`.

```go check="NewTableWidget,NewTextColumn,CanView"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{tinoleaf.NewTextColumn(&o.Code)}
}).CanView(policies.ViewAdminPanel)
```

### `Query` {#query}

Narrows the rows shown in the widget (for example, pending orders only). The callback always runs **after** `resource.Query(ctx, user)` and soft-delete live filtering, and is wrapped inside a parenthesized `WhereGroup` so even `OrWhere` clauses cannot escape resource scoping; errors stay isolated to this widget's `500` response.

{{go-snippet:pending-orders-widget}}

## Testing {#testing}

```go check="ActingAs,Get,AssertOK,AssertForbidden"
client.ActingAs(adminUser).Get("/admin/_widgets/don-moi").AssertOK()
client.ActingAs(viewerUser).Get("/admin/_widgets/don-moi").AssertForbidden()
```

:::cards
- widgets/stats-widget | StatsWidget | Build KPI metric cards with `NewStatsWidget` and `tinoleaf.Value`.
- tables/text-column | TextColumn | Reference all Go column constructors usable inside `NewTableWidget`.
:::
