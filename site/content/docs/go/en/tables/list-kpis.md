---
title: List header KPI strip
navTitle: List header KPI strip
groupTitle: Guides
description: Declare Resource.ListKPIs in Go to display 1–6 fixed business KPI tiles above a resource list table (aggregated in 1 SQL query via LoadBatch, with one-click TableTab filtering) and up to 2 collapsed detail charts.
order: 52.9
---

On operational lists such as orders, billing, or inventory, `Resource.ListKPIs` renders a **compact strip of 1–6 fixed business KPIs** directly above the list table, optionally paired with **1–2 detail charts inside a closed-by-default collapsible section**. Unlike the [selection summary bar](tables/summaries) in the table footer (which tracks active filters and ticked rows), the list KPI strip reflects global resource metrics inside the viewer's `Query(ctx, user)` scope and **never re-fetches** on pagination, sorting, or search.

## Declaring `ListKPIs` with a single SQL batch query {#declaring}

Assign `ListKPIs: func() *tinoleaf.ListKPIs[User]` on a `Resource` (defaults to `nil`, leaving JSON unchanged when unused). Prefer `.LoadBatch(..)` to compute all tiles in **one aggregate SQL query** over `Query(ctx, w.User)`:

{{snippet:order-list-kpis}}

For independent tiles, attach `.Load(..)` directly to each `*ListKPI[U]` and optionally pass `.WithNote(..)`:

```go check="NewListKPIs,NewNumberKPI,NewMoneyKPI,NewPercentKPI,KPIVal,WithNote,Decimals,Icon,Color,FilterTab,Load,ChartsLabel"
tinoleaf.NewListKPIs[models.User]().
	KPI(
		tinoleaf.NewNumberKPI[models.User]("pending", "Pending").
			Icon(schema.IconClock).
			Color(schema.ColorWarning).
			FilterTab("pending").
			Load(func(ctx context.Context, w tinoleaf.WidgetContext[models.User]) (tinoleaf.ListKPIValue, error) {
				cnt, err := model.Query[models.Order]().WhereEq("status", models.OrderStatusNew).Count(ctx)
				return tinoleaf.KPIVal(float64(cnt)).WithNote("New orders"), err
			}),
		tinoleaf.NewPercentKPI[models.User]("cancel-rate", "Cancel rate").
			Decimals(1).
			Color(schema.ColorDanger).
			Load(func(context.Context, tinoleaf.WidgetContext[models.User]) (tinoleaf.ListKPIValue, error) {
				return tinoleaf.KPIVal(2.5), nil
			}),
	).
	ChartsLabel("View order charts")
```

## One-click filter shortcuts and collapsed charts {#interaction}

- **Click a tile to filter:** call `.FilterTab("pending")` pointing to a declared `TableTab` on `Table` (cannot reference an `IsAll` tab). Clicking the tile activates `?tab=pending` and highlights the tile; clicking the active tile again clears back to the all-records tab. When the target tab is hidden for the current user, the tile still shows its figure without being clickable.
- **Zero extra requests while browsing:** the renderer caches list KPIs by resource slug only, so pagination, page size changes, sorting, searching, and filter tabs trigger **zero** calls to `GET {path}/_list-kpis/{resource}`. Any write mutation on the resource refreshes the strip automatically.
- **Closed-by-default detail charts:** attach up to 2 `*ChartWidget[U]` widgets with `.Chart(..)`. While collapsed, **zero** `GET {path}/_widgets/{id}` requests or SQL queries run until the user opens the section.

## Scoping, error isolation, and boot checks {#security}

- **Always query through `Query(ctx, w.User)`:** derive every `LoadBatch` and `Load` query from `Query(ctx, w.User)` (adding `.WhereNull("deleted_at")` on soft-delete models) so each user sees numbers matching their own list scope.
- **Automatic `CanViewAny` gate on detail charts:** even if a `ChartWidget` passed to `ListKPIs.Chart(..)` omits `.CanView(..)`, `GET {path}/_widgets/{id}` automatically checks `Resource.CanViewAny` before validating `?range=` (`403` before `422`).
- **Isolated tile and batch failures:** per-tile errors, `NaN`/`±Inf` values, and whole-batch errors are reported once via `laravel.Report` and answered as `200 ListKPIsData` with `"error": true`, never leaking SQL text or breaking the table.
- **Boot-time validation:** startup fails immediately on 0 or > 6 tiles, duplicate/invalid tile slugs, invalid 3-letter ISO 4217 currency on `NewMoneyKPI`, missing `Load`/`LoadBatch`, unknown or `IsAll` `FilterTab`, > 2 detail charts, or a chart id colliding with any other widget in the panel.

:::cards
- tables/summaries | Selection summary bar | Filtered table totals and instant client-side row reconciliation in the footer.
- tables/shortcuts-and-tabs | Shortcuts bar and saved views | Declare `TableTab` shortcuts linked via `.FilterTab(..)` on list KPIs.
- widgets/chart-widget | Charts (`ChartWidget`) | Configure line, bar, area, or donut charts for the collapsed detail panel.
:::
