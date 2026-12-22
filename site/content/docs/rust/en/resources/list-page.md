---
title: List page
navTitle: List page
description: Configure how Resource::table projects rows, loads belongs_to relationship titles, sorts with primary-key tie-breaking, and paginates records.
order: 32
---

A resource's list page lives at `{path}/{slug}` and loads rows from `GET {path}/_rows/{slug}` once `can_view_any(user)` succeeds.

## Strict row projection {#row-projection}

Tinoleaf never serializes the raw ORM model struct directly to the browser. Each row in `Rows.data` contains only:

- `_key`: the record's primary key serialized as a string (`"12"`).
- `_can`: `{ "view": bool, "update": bool, "delete": bool }` evaluated per row against `can_view`, `can_update`, and `can_delete`.
- The declared columns in `Resource::table` (plus any secondary field referenced by `TextColumn::description`).

{{snippet:product-table}}

## Scoped `belongs_to` relationship titles {#relationship-titles}

When a column uses `.relationship(Category::name)`, Tinoleaf projects the flattened dotted key `"category.name"` in each row. Rather than calling an unscoped ORM `.with()`, Tinoleaf resolves the target model's resource (`CategoryResource`):

1. If the signed-in user does not pass `CategoryResource::can_view_any(user)`, the cell is left empty (`null`).
2. Otherwise, Tinoleaf runs one batch query through `CategoryResource::query(user)` for the foreign keys on the current page, ensuring row-level scoping on `Category` is respected everywhere its title appears.

## Sorting, pagination, and empty states {#sorting-and-pagination}

- **Default sort and tie-breaking:** `.default_sort(Product::name, SortDirection::Asc)` sets the initial ordering (when omitted, Tinoleaf orders by primary key descending). Whenever a table sorts by a non-key column, Tinoleaf appends the primary key as a secondary sort column so pages never duplicate or skip rows. All SQL column references are table-qualified (`products.name`) so joins inside `query(user)` never cause ambiguous column errors.
- **Page size:** `.per_page(25)` chooses the default page size from `{10, 25, 50, 100}` (`Panel::check` rejects other numbers, and out-of-range `per_page` query parameters fall back to the table's default).
- **Empty state:** `.empty_state("Chưa có sản phẩm", Some("Tạo sản phẩm đầu tiên để mở bán."))` customizes the title and optional subtitle shown when no rows match.

```rust check="Table,per_page,empty_state,default_sort,SortDirection,Desc"
table
    .default_sort(Product::id, SortDirection::Desc)
    .per_page(50)
    .empty_state("Chưa có sản phẩm", Some("Thêm sản phẩm đầu tiên vào cửa hàng."))
```

:::cards
- tables/columns | Columns | Explore all six typed column builders and responsive breakpoints.
- tables/search-and-filters | Search and filters | Add accent-insensitive SQLite search, select chips, and ternary filters.
- tables/shortcuts-and-tabs | Shortcuts bar and saved views | Add preset filter tabs with async scoped badge counts and personal or team-shared saved shortcuts.
:::
