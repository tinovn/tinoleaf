---
title: Global search (⌘K)
navTitle: Global search
description: Enable panel-wide ⌘K / Ctrl+K search on the Topbar with globally_searchable_columns, global_search_subtitle, and Panel::global_search_placeholder in Rust.
order: 86
---

Global search activates the **`⌘K` / `Ctrl+K`** dropdown directly on the `Topbar` (Tino Design System v2). From any screen, operators can type accent-insensitive Vietnamese or English keywords to jump straight to a navigation page or open matching records across resources.

## Declare searchable columns on a Resource {#declare-resource}

By default every resource returns an empty slice and stays **out** of global search. Opt a resource in by implementing `globally_searchable_columns()` with typed string columns of `Self::Model`, and optionally `global_search_subtitle()` for the secondary line below each hit title:

```rust check="Resource,Column,globally_searchable_columns,global_search_subtitle"
impl Resource for ProductResource {
    // ...
    fn globally_searchable_columns() -> &'static [Column<Product, String>] {
        &[Product::name, Product::sku]
    }

    fn global_search_subtitle(record: &Product) -> Option<String> {
        Some(format!("SKU: {}", record.sku))
    }
}
```

- `globally_searchable_columns()` takes `&'static [Column<Self::Model, String>]`, so non-string columns or columns from another model fail at `cargo build` time.
- `global_search_subtitle(record)` runs only on records already filtered by `query(user)` and returns `Option<String>` (`None` by default). The renderer prefixes the resource label, e.g. `"Products · SKU: BM-001"`.

## Customize the placeholder on `Panel` {#panel-option}

Call `.global_search_placeholder(..)` on `Panel` to customize the hint shown in the Topbar trigger and dropdown search box:

```rust check="Panel,make,path,global_search_placeholder"
Panel::make("admin")
    .path("/admin")
    .global_search_placeholder("Search orders, products, customers…")
```

When omitted, the renderer falls back to its localized default (`"Tìm bản ghi, trang…"` / `"Search records, pages…"`). Passing an empty or whitespace-only placeholder fails `Panel::check` at startup.

## Startup validation (`Panel::check`) {#boot-checks}

At boot, `Panel::check` verifies every column returned by `globally_searchable_columns()`:

- **Plain SQL identifiers:** column names may contain only ASCII letters, digits, and `_`.
- **No duplicates:** each column may appear at most once per resource.
- **No sensitive fields:** credentials, secrets, and sensitive personal identifiers (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, `api_token`, `client_secret`, `ssn`, `cccd`, …) abort startup with a fix-it message pointing to `globally_searchable_columns()`.

## Keyboard and Topbar UX {#topbar-ux}

The renderer wires directly into `Topbar.search` from `tino-ui` (no standalone center dialog):

- **Hidden when unavailable:** the search trigger appears only when `_schema` includes `global_search` (at least one globally searchable resource passes `can_view_any(user)`).
- **Keyboard shortcuts:** `⌘K` / `Ctrl+K` opens the dropdown, `ArrowUp` / `ArrowDown` moves the active suggestion, `Enter` opens the highlighted item, and `Escape` closes the tray and returns focus to the trigger.
- **Quick navigation + server hits:** matching pages from `navigation` (accent-insensitive) appear immediately at the top, followed by records from `GET {path}/_search?q=` (`180 ms` debounce, `AbortController` cancellation for superseded requests, and a `15 s` cache under `[panel, "global-search", trimmedQuery]`).
- **`Enter` with no selected item:** applies `?q=` to the current list page when its table is searchable; otherwise navigates to the first searchable resource in `navigation` with `?q=`.
- **Responsive layout:** below `1241 px` the bar collapses to a circular search icon button; at `≤ 767 px` the dropdown spans the full viewport width under the Topbar.

## Server security contract {#server-security}

`GET {path}/_search?q=` follows `schema/v1/http-contract.md`:

| Rule | Server behavior |
| --- | --- |
| Panel authentication | Requires an authenticated panel session (`401`) passing `access` and `login_guard` (`403`) |
| Rate limiting | Caps each user at `60` requests/minute (`429` with `Retry-After`) |
| Query validation | Trims `q`; empty returns `{"hits": []}`; more than `100` Unicode characters returns `422` |
| Scoping & soft deletes | Queries only resources where `can_view_any(user)` is true, always starts from `query(user)`, and excludes `deleted_at IS NOT NULL` on soft-deleted resources |
| Result caps | `LIMIT 5` per resource and at most `20` hits across the panel |
| Target `href` | Picks the View page (when `infolist` exists and `can_view` allows), else Edit (`can_update`), else the resource list filtered with `?q=` |

:::cards
- panels | Panels | Review all `Panel` options including `.global_search_placeholder(..)`.
- panels/boot-checks | Boot checks | See every startup validation rule enforced by `Panel::check`.
- resources/scoping | Row scoping | Learn how `query(user)` guards every read endpoint including `_search`.
:::
