---
title: Global search (⌘K)
navTitle: Global search
description: Enable panel-wide ⌘K / Ctrl+K search on the Topbar with GlobalSearchColumns, GlobalSearchSubtitle, and Panel.GlobalSearchPlaceholder in Go.
order: 86
---

Global search activates the **`⌘K` / `Ctrl+K`** dropdown directly on the `Topbar` (Tino Design System v2). From any screen, operators can type accent-insensitive Vietnamese or English keywords to jump straight to a navigation page or open matching records across resources.

## Declare searchable columns on `Resource` {#declare-resource}

By default `GlobalSearchColumns` is `nil` and a resource stays **out** of global search. Opt a resource in by returning pointers to string fields (`string` or `*string`) of the prototype model `p`, and optionally set `GlobalSearchSubtitle` for the secondary line below each hit title:

```go check="Resource,GlobalSearchColumns,GlobalSearchSubtitle"
&tinoleaf.Resource[models.Product, models.User]{
	Slug:        "products",
	Label:       "product",
	PluralLabel: "Products",
	GlobalSearchColumns: func(p *models.Product) []any {
		return []any{&p.Name, &p.SKU}
	},
	GlobalSearchSubtitle: func(p *models.Product) string {
		return "SKU: " + p.SKU
	},
	// ...
}
```

- Every entry in `GlobalSearchColumns` must point to a string database column (`string` or `*string`) on the prototype `p`. Passing `nil`, a pointer outside `p`, or a non-string column fails startup during `laravel.New`.
- `GlobalSearchSubtitle(record)` runs only on records already filtered by `Query(ctx, user)`; returning `""` (or leaving it `nil`) omits the subtitle. The renderer prefixes the resource label, e.g. `"Products · SKU: BM-001"`.

## Customize the placeholder on `Panel` {#panel-option}

Call `.GlobalSearchPlaceholder(..)` on `Panel` to customize the hint shown in the Topbar trigger and dropdown search box:

```go check="NewPanel,Path,GlobalSearchPlaceholder"
panel := tinoleaf.NewPanel[models.User]("admin").
	Path("/admin").
	GlobalSearchPlaceholder("Search orders, products, customers…")
```

When omitted, the renderer falls back to its localized default (`"Tìm bản ghi, trang…"` / `"Search records, pages…"`). Passing an empty or whitespace-only string fails startup in `tinoleaf.New`.

## Startup validation (`tinoleaf.New`) {#boot-checks}

During `laravel.New`, Tinoleaf validates every column declared in `GlobalSearchColumns`:

- **Model string columns only:** each pointer must resolve to a `string` or `*string` column of model `M`.
- **Plain SQL identifiers and no duplicates:** column names may contain only ASCII letters, digits, and `_`, with no repeated columns.
- **No sensitive fields:** credentials, secrets, and sensitive personal identifiers (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, `api_token`, `client_secret`, `ssn`, `cccd`, …) fail startup with a message instructing you to remove them from `GlobalSearchColumns`.

## Keyboard and Topbar UX {#topbar-ux}

The shared renderer wires directly into `Topbar.search` from `tino-ui` (no standalone center dialog):

- **Hidden when unavailable:** the search trigger appears only when `_schema` includes `global_search` (at least one globally searchable resource passes `CanViewAny`).
- **Keyboard shortcuts:** `⌘K` / `Ctrl+K` opens the dropdown, `ArrowUp` / `ArrowDown` moves the active suggestion, `Enter` opens the highlighted item, and `Escape` closes the tray and returns focus to the trigger.
- **Quick navigation + server hits:** matching pages from `navigation` (accent-insensitive) appear immediately at the top, followed by records from `GET {path}/_search?q=` (`180 ms` debounce, `AbortController` cancellation for superseded requests, and a `15 s` cache under `[panel, "global-search", trimmedQuery]`).
- **`Enter` with no selected item:** applies `?q=` to the current list page when its table is searchable; otherwise navigates to the first searchable resource in `navigation` with `?q=`.
- **Responsive layout:** below `1241 px` the bar collapses to a circular search icon button; at `≤ 767 px` the dropdown spans the full viewport width under the Topbar.

## Server security contract {#server-security}

`GET {path}/_search?q=` follows `schema/v1/http-contract.md`:

| Rule | Server behavior |
| --- | --- |
| Panel authentication | Requires an authenticated panel session (`401`) passing `Access` and `LoginGuard` (`403`) |
| Rate limiting | Caps each user at `60` requests/minute (`429` with `Retry-After`) |
| Query validation | Trims `q`; empty returns `{"hits": []}`; more than `100` Unicode characters returns `422` |
| Scoping & soft deletes | Queries only resources where `CanViewAny` allows, always starts from `Query(ctx, user)`, and excludes `deleted_at IS NOT NULL` when `SoftDelete` is set |
| Result caps | `LIMIT 5` per resource and at most `20` hits across the panel |
| Target `href` | Picks the View page (when `Infolist` exists and `CanView` allows), else Edit (`CanUpdate`), else the resource list filtered with `?q=` |

:::cards
- panels | Panels | Review all `NewPanel` options including `.GlobalSearchPlaceholder(..)`.
- panels/boot-checks | Boot checks | See every startup check enforced by `tinoleaf.New`.
- resources/scoping | Row scoping | Learn how `Query(ctx, user)` guards every read endpoint including `_search`.
:::
