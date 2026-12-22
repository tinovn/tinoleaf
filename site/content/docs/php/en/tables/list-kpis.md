---
title: List header KPI strip
navTitle: List header KPI strip
groupTitle: Guides
description: Declare Resource::listKpis() in PHP to render 1–6 fixed business KPI tiles above a resource list table (aggregated in 1 SQL query via loadBatch, with one-click TableTab filtering) and up to 2 collapsed detail charts.
order: 52.9
---

On operational lists such as orders, billing, or inventory, `Resource::listKpis()` displays a **compact strip of 1–6 fixed business KPIs** directly above the list table, optionally paired with **1–2 detail charts inside a closed-by-default collapsible section**. Unlike the [selection summary bar](tables/summaries) in the table footer (which tracks active filters and ticked rows), the list KPI strip reflects global resource metrics inside the viewer's `static::query($user)` scope and **never re-fetches** on pagination, sorting, or search.

## Declaring `listKpis()` with a single SQL batch query {#declaring}

Override `public static function listKpis(): ?ListKpis` on a `Resource` (returns `null` by default, leaving JSON unchanged when unused). Use `->loadBatch(..)` to compute all tiles in **one aggregate SQL query** over `self::query($ctx->user)` (automatically excluding soft-deleted records when the model uses `SoftDeletes`):

{{snippet:order-list-kpis}}

For independent tiles, attach `->load(..)` directly to each `ListKpi` and optionally pass a short note via `ListKpiValue::of($value, $note)`:

```php check="ListKpis,ListKpi,ListKpiValue,Icon,Color,make,kpis,number,percent,decimals,icon,color,filterTab,load,chartsLabel,of"
ListKpis::make()
    ->kpis([
        ListKpi::number('pending', 'Pending')
            ->icon(Icon::Clock)
            ->color(Color::Warning)
            ->filterTab('pending')
            ->load(static fn (WidgetContext $ctx): ListKpiValue => ListKpiValue::of(
                self::query($ctx->user)->where('status', 'new')->count(),
                'New orders',
            )),
        ListKpi::percent('cancel-rate', 'Cancel rate')
            ->decimals(1)
            ->color(Color::Danger)
            ->load(static fn (): ListKpiValue => ListKpiValue::of(2.5)),
    ])
    ->chartsLabel('View order charts');
```

## One-click filter shortcuts and collapsed charts {#interaction}

- **Click a tile to filter:** call `->filterTab('pending')` pointing to a declared `TableTab` on `table()` (cannot target `TableTab::all(...)`). Clicking the tile activates `?tab=pending` and highlights the tile; clicking the active tile again clears back to the all-records tab. When the target tab is hidden for the viewer, the tile still displays its number without acting as a button.
- **Zero extra requests while browsing:** the renderer caches list KPIs by resource slug only, so pagination, page size changes, sorting, searching, and filter tabs issue **zero** calls to `GET {path}/_list-kpis/{resource}`. Any write mutation on the resource refreshes the strip automatically.
- **Closed-by-default detail charts:** attach up to 2 `ChartWidget` instances via `->charts([...])` or `->chart(...)`. While collapsed, **zero** `GET {path}/_widgets/{id}` requests or SQL queries run until the user expands the section.

## Scoping, error isolation, and boot checks {#security}

- **Always query through `static::query($ctx->user)`:** start every `loadBatch` and `load` query from `self::query($ctx->user)` so users with different scopes see numbers matching their own lists (with `SoftDeletes` automatically excluding trashed records).
- **Automatic `canViewAny` gate on detail charts:** even when a `ChartWidget` in `ListKpis::charts([...])` omits `->canView(..)`, `GET {path}/_widgets/{id}` automatically enforces `$resourceClass::canViewAny($user)` before validating `?range=` (`403` before `422`).
- **Isolated tile and batch failures:** per-tile exceptions, `NAN`/`INF` values, and whole-batch exceptions are reported once via `report()` and answered as `200 ListKpisData` with `"error": true`, never leaking SQL errors or breaking the table.
- **Boot-time validation (`Panel::check()`):** startup fails immediately on 0 or > 6 tiles, duplicate/invalid tile slugs, invalid 3-letter ISO 4217 currency on `ListKpi::money`, missing `load`/`loadBatch`, unknown or `isAll` `filterTab`, > 2 detail charts, or a chart id colliding with any other widget in the panel.

:::cards
- tables/summaries | Selection summary bar | Filtered table totals and instant client-side row reconciliation in the footer.
- tables/shortcuts-and-tabs | Shortcuts bar and saved views | Declare `TableTab` shortcuts linked via `->filterTab(..)` on list KPIs.
- widgets/chart-widget | Charts (`ChartWidget`) | Configure line, bar, area, or donut charts for the collapsed detail panel.
:::
