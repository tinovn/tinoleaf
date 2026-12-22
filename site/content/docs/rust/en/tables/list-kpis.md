---
title: List header KPI strip
navTitle: List header KPI strip
groupTitle: Guides
description: Declare Resource::list_kpis() in Rust to show 1–6 fixed business KPI tiles above a resource list table (aggregated in 1 SQL query via load_batch, with one-click TableTab filtering) and up to 2 collapsed detail charts.
order: 52.9
---

On operational lists such as orders, billing, or inventory, `Resource::list_kpis()` renders a **compact strip of 1–6 fixed business KPIs** directly above the list table, optionally paired with **1–2 detail charts inside a closed-by-default collapsible section**. Unlike the [selection summary bar](tables/summaries) in the table footer (which follows active filters and ticked rows), the list KPI strip reflects global resource metrics inside the viewer's `Self::query(user)` scope and **never re-fetches** on pagination, sorting, or search.

## Declaring `list_kpis()` with a single SQL batch query {#declaring}

Override `fn list_kpis() -> Option<ListKpis<Self::User>>` on a `Resource` (returns `None` by default, leaving JSON untouched for resources that do not opt in). Use `.load_batch(..)` to compute every tile in **one aggregate SQL query** over `Self::query(&ctx.user)`:

{{snippet:order-list-kpis}}

For independent tiles, attach `.load(..)` directly to each `ListKpi` and optionally add a short `.note(..)`:

```rust check="ListKpis,ListKpi,ListKpiValue,Icon,Color,new,kpi,number,money,percent,decimals,icon,color,filter_tab,load,note,charts_label"
ListKpis::new()
    .kpi(
        ListKpi::number("pending", "Pending")
            .icon(Icon::Clock)
            .color(Color::Warning)
            .filter_tab("pending")
            .load(|ctx| async move {
                let count = OrderResource::query(&ctx.user)
                    .filter(Order::status.eq(OrderStatus::New))
                    .count()
                    .await?;
                Ok(ListKpiValue::new(count).note("New orders"))
            }),
    )
    .kpi(
        ListKpi::percent("cancel-rate", "Cancel rate")
            .decimals(1)
            .color(Color::Danger)
            .load(|_ctx| async { Ok(ListKpiValue::new(2.5)) }),
    )
    .charts_label("View order charts")
```

## One-click filter shortcuts and collapsed charts {#interaction}

- **Click a tile to filter:** call `.filter_tab("pending")` pointing to a declared `TableTab` on `Self::table()` (cannot target an `is_all` tab). Clicking the tile activates `?tab=pending` and highlights the tile; clicking the active tile again returns to the all-records tab. If the target tab is hidden for the current viewer, the tile still shows its figure without acting as a button.
- **Zero extra requests while browsing:** the renderer caches list KPIs by resource slug only, so changing page, page size, sort order, search query, or filter tab issues **zero** calls to `GET {path}/_list-kpis/{resource}`. Any mutation on the resource (create, edit, inline cell edit, custom action, delete, restore, CSV import) automatically invalidates and refreshes the strip.
- **Closed-by-default detail charts:** attach up to 2 `ChartWidget` instances via `.chart(..)`. While collapsed, no chart DOM mounts, no chart chunk loads, and **zero** `GET {path}/_widgets/{id}` requests or SQL queries run until the user expands the panel.

## Scoping, error isolation, and boot checks {#security}

- **Always query through `Self::query(&ctx.user)`:** build every `load_batch` and `load` query from `Self::query(&ctx.user)` (adding `.filter(Model::deleted_at.is_null())` on soft-delete models) so each user sees numbers matching their own scoped list.
- **Automatic `can_view_any` gate on detail charts:** even when a `ChartWidget` passed to `ListKpis::chart(..)` omits `.can_view(..)`, `GET {path}/_widgets/{id}` automatically enforces `Self::can_view_any(user)` before validating `?range=` (`403` before `422`).
- **Isolated tile and batch failures:** a failing tile closure, non-finite float (`NaN`/`Infinity`), or failed `load_batch` query is reported once via `laravel::report` and answered as `200 ListKpisData` with `"error": true` for the affected tiles — never leaking SQL strings or breaking the table below.
- **Boot-time validation (`Panel::check`):** startup stops immediately if a resource declares 0 or > 6 tiles, duplicate/invalid tile slugs, invalid 3-letter ISO 4217 currency on `ListKpi::money`, a tile with neither `.load(..)` nor `load_batch(..)`, an unknown or `is_all` `filter_tab`, > 2 detail charts, or a chart id colliding with any other widget in the panel.

:::cards
- tables/summaries | Selection summary bar | Filtered table totals and instant client-side row reconciliation in the footer.
- tables/shortcuts-and-tabs | Shortcuts bar and saved views | Declare `TableTab` shortcuts linked via `.filter_tab(..)` on list KPIs.
- widgets/chart-widget | Charts (`ChartWidget`) | Configure line, bar, area, or donut charts for the collapsed detail panel.
:::
