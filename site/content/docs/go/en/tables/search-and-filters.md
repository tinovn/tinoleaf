---
title: Search and filters
navTitle: Search and filters
groupTitle: Guides
description: Configure accent-insensitive Vietnamese search across SQLite, PostgreSQL, and MySQL, chip and relationship SelectFilters, TernaryFilters, and whitelist-validated sorting in Go.
order: 52
---

Tinoleaf validates every `q`, `filter[name]`, `sort`, `dir`, and `per_page` parameter against your table's whitelist, binding all values safely and returning `422` for undeclared or invalid parameters.

## Accent-insensitive Vietnamese search {#search}

Mark any direct `TextColumn` with `.Searchable()` to enable the table search input (`GET _rows/{slug}?q=...`):

- **Vietnamese folding on SQLite, PostgreSQL, and MySQL:** Tinoleaf always folds the query with `fold.Contains(fold.Fold(q))` and folds the column with the same table on every dialect—`tinoleaf_fold(col)` (or nested `replace()`) on SQLite, a single `translate(lower(cast(... as text)), ...)` on PostgreSQL, and backtick-quoted nested `replace()` over `lower(cast(... as char))` on MySQL/MariaDB. Searching `banh mi` or `dak lak` matches both NFC (`Bánh mì Đắk Lắk`) and NFD (`Ba\u0301nh mi\u0300`) rows.
- **Safety and limits:** `fold.Contains` escapes `\`, `%`, and `_` on every database driver (`escape '\'` on SQLite and PostgreSQL, `escape '\\'` on MySQL/MariaDB), and `q` is capped at 100 Unicode characters (`422` if longer).
- **`belongs_to` relationship columns:** columns using `tinoleaf.BelongsTo(..)` (or `.BelongsTo(..)` / `.Relationship(..)`) support both `.Searchable()` and `.Sortable()` through subqueries scoped to the target resource's `CanViewAny` and `Query(ctx, user)` (zero row duplication, and automatically hidden/ignored when the user cannot view the target resource). See the Databases and search guide for foreign-key and title-column indexing tips.

## `NewSelectFilter` and `.Chips()` {#select-filter}

`tinoleaf.NewSelectFilter(&p.Field)` filters rows matching the chosen value:

- **Static options + chips:** `.Option("vip", "Thân thiết")...Chips()` renders selectable filter chips directly above the table:

{{go-snippet:customer-table}}

- **Relationship filter:** `tinoleaf.NewSelectFilter(&p.CategoryID).Label("Danh mục").Relationship(func(c *models.Category) *string { return &c.Name })` loads up to 50 choices from `_options/{resource}/{field}`, scoped by `Categories.Query(ctx, user)` and `CanViewAny`. Chain `.Searchable()` to add a search input inside the dropdown.

## `NewTernaryFilter` for boolean columns {#ternary-filter}

`tinoleaf.NewTernaryFilter(&p.IsVisible)` builds a three-state filter (all, `true`, or `false`) on any `BoolValue` field, with custom labels:

```go check="NewTernaryFilter,Label,TrueLabel,FalseLabel"
tinoleaf.NewTernaryFilter(&p.IsVisible).
	Label("Trên cửa hàng").
	TrueLabel("Đang hiện").
	FalseLabel("Đang ẩn")
```

## Default filters and empty parameters {#default-filters}

- Call `.Default(val)` on `NewSelectFilter` (or `.Default(bool)` on `NewTernaryFilter`) to emit a default value in `_schema`. When `NewSelectFilter` declares static `.Option(..)` choices, `tinoleaf.New` enforces that the default belongs to those options.
- The renderer applies defaults via the URL when first opening the table; the server **never** auto-applies defaults on `_rows` or `_export`.
- When an operator clears a filter with a default, the URL sends an empty `?filter[<name>]=` — the server treats empty values as unfiltered (no `422`) for both `SelectFilter` and `TernaryFilter` on `_rows` and `_export`.

## `NewDateRangeFilter` and sentence advanced filters {#date-range-and-advanced-filters}

- **`NewDateRangeFilter`:** filters `?filter[<name>]=YYYY-MM-DD..YYYY-MM-DD` (open-ended `from..` / `..to`, `.Presets()`, and `panel.timezone` midnight conversion for `time.Time` fields).
- **Sentence advanced filters (`.AdvancedFilters()`):** composes up to 10 flat `all` / `any` natural-language rules inside the **"Filters"** button (`?rules=<FilterQuery JSON>`, ≤ 2048 bytes), wrapped in `q.WhereGroup(...)` after `Query(ctx, user)` with startup sensitive-field checks.

:::cards
- tables/date-range-filter | DateRangeFilter | Inclusive from..to date range filter with quick presets and panel-timezone boundaries.
- tables/advanced-filters | Sentence advanced filters | Compose up to 10 flat all/any natural-language conditions inside the Filters button.
- guides/databases-and-search | Databases and search | Configure PostgreSQL or MySQL and index Vietnamese accent-insensitive search.
- tables/sqlitefold | SQLite accent folding | Deep dive into `go/sqlitefold` and `go/fold` internals.
- reference/http-contract | Schema v1 and HTTP contract | Check exact `_rows` and `_options` query parameter validation rules.
:::
