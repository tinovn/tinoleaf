---
title: Search and filters
navTitle: Search and filters
groupTitle: Guides
description: Configure accent-insensitive Vietnamese search on SQLite, chip and relationship SelectFilters, TernaryFilters, and whitelist-validated sorting in Go.
order: 52
---

Tinoleaf validates every `q`, `filter[name]`, `sort`, `dir`, and `per_page` parameter against your table's whitelist, binding all values safely and returning `422` for undeclared or invalid parameters.

## Accent-insensitive Vietnamese search {#search}

Mark any direct `TextColumn` with `.Searchable()` to enable the table search input (`GET _rows/{slug}?q=...`):

- **Vietnamese folding on SQLite:** with `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` imported, SQLite evaluates `tinoleaf_fold(col) LIKE ? ESCAPE '\'` against `fold.Contains(fold.Fold(q))` (without `sqlitefold`, Tinoleaf generates nested `replace()` calls with identical results). Searching `banh mi` or `bk-0142` matches `Bánh mì bơ tỏi` and `BK-0142`.
- **Safety and limits:** `fold.Contains` escapes `\`, `%`, and `_` on every database driver, and `q` is capped at 100 Unicode characters (`422` if longer).
- **Other drivers and relationships:** on PostgreSQL or MySQL in `go/v0.1.0`, search runs a plain `LIKE` without accent folding and logs a boot warning. Relationship columns (`.Relationship(..)`) cannot be marked `Searchable` or `Sortable` in `go/v0.1.0`.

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

:::cards
- tables/sqlitefold | SQLite accent folding | Deep dive into `go/sqlitefold` and `go/fold` internals.
- reference/http-contract | Schema v1 and HTTP contract | Check exact `_rows` and `_options` query parameter validation rules.
:::
