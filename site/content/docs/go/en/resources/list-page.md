---
title: List page
navTitle: List page
description: Configure how Resource.Table projects rows, loads belongs_to relationship titles, sorts with primary-key tie-breaking, and paginates records in Go.
order: 32
---

A resource's list page lives at `{path}/{slug}` and loads rows from `GET {path}/_rows/{slug}` after `CanViewAny` succeeds.

## Strict row projection {#row-projection}

Tinoleaf never marshals the raw Go model struct directly to JSON. Each row in `Rows.data` contains only:

- `_key`: the record's primary key formatted as a string (`"12"`, UUID, or ULID).
- `_can`: `{ "view": bool, "update": bool, "delete": bool }` evaluated per row against `CanView(record)`, `CanUpdate(record)`, and `CanDelete(record)`.
- The columns declared in `Resource.Table` (plus any secondary field referenced by `TextColumn.Description`).

{{go-snippet:product-table}}

## Scoped `belongs_to` relationship titles {#relationship-titles}

When a column calls `.Relationship(func(c *models.Category) *string { return &c.Name })`, Tinoleaf emits the dotted key `"category.name"` in each row by querying the target model's resource (`Categories`):

1. If the user fails `Categories.CanViewAny`, the relationship cell is `null`.
2. Otherwise, Tinoleaf batch-loads matching target records through `Categories.Query(ctx, user)`, preserving any row-level scoping on `models.Category`.

## Sorting, pagination, and empty states {#sorting-and-pagination}

- **Default sort and tie-breaking:** `.DefaultSort(&p.Name, tinoleaf.Asc)` sets the initial order (otherwise newest primary key first). When sorting by a non-key column, Tinoleaf appends the table-qualified primary key as a secondary sort so pagination never repeats or drops rows.
- **Page size:** `.PerPage(25)` picks the default page size from `{10, 25, 50, 100}` (checked at boot; invalid `per_page` query values clamp back to the table's default).
- **Empty state:** `.EmptyState("Chưa có sản phẩm", "Thêm sản phẩm đầu tiên vào cửa hàng.")` customizes the title and subtitle shown when no rows match.

```go check="NewTable,DefaultSort,Desc,PerPage,EmptyState"
tinoleaf.NewTable().
	DefaultSort(&p.ID, tinoleaf.Desc).
	PerPage(50).
	EmptyState("Chưa có sản phẩm", "Thêm sản phẩm đầu tiên vào cửa hàng.")
```

:::cards
- tables/columns | Columns | Explore all six Go column builders and responsive breakpoints.
- tables/search-and-filters | Search and filters | Add `sqlitefold` Vietnamese search, chip filters, and ternary filters.
- tables/shortcuts-and-tabs | Shortcuts bar and saved views | Add preset filter tabs with async scoped badge counts and personal or team-shared saved shortcuts.
:::
