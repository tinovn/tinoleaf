---
title: Search and filters
navTitle: Search and filters
groupTitle: Guides
description: Configure accent-insensitive Vietnamese search across SQLite, PostgreSQL, and MySQL, chip and relationship SelectFilters, TernaryFilters, and whitelist-validated sorting in Rust.
order: 52
---

Tinoleaf validates every `q`, `filter[name]`, `sort`, `dir`, and `per_page` parameter against your table's whitelist, binding all values safely and returning `422` for undeclared or invalid parameters.

## Accent-insensitive Vietnamese search {#search}

Mark any direct `TextColumn` with `.searchable()` to enable the table search input (`GET _rows/{slug}?q=...`):

- **Vietnamese folding on SQLite, PostgreSQL, and MySQL:** Tinoleaf normalizes the query in Rust (mapping all 134 Vietnamese accented vowels and `đ`/`Đ` plus stripping Unicode combining marks `U+0300..U+036F` for NFD text) and folds database columns with the same table on every dialect—nested `replace()` on SQLite and MySQL/MariaDB, and a single `translate(lower(cast(... as text)), ...)` on PostgreSQL. Searching `banh mi` or `dak lak` matches both NFC (`Bánh mì Đắk Lắk`) and NFD (`Ba\u0301nh mi\u0300`) rows.
- **Safety and limits:** SQL `LIKE` wildcards (`%`, `_`, `\`) are escaped on every dialect so literal characters match themselves, and `q` is capped at 100 Unicode characters (`422` if longer).
- **`belongs_to` relationship columns:** columns using `.belongs_to(..)` (or `.relationship(..)`) support both `.searchable()` and `.sortable()` through subqueries scoped to `TargetResource::can_view_any(user)` and `TargetResource::query(user)` (zero row duplication, and automatically hidden/ignored when the user cannot view the target resource). See the Databases and search guide for foreign-key and title-column indexing tips.

## Your own search condition {#search-using}

Folding every searchable column reads every row, which is slow on large tables. `Table::search_using` replaces it with your own condition, for example on an indexed `tsvector` column:

```rust check="search_using"
table.search_using(|query, text| {
    query.filter(raw!("products.search_index @@ websearch_to_tsquery('simple', {text})"))
})
```

- `query` already holds `Resource::query(user)`, the trash state, and the open tab. Only add conditions to it. Values in `raw!` are bound, never pasted into the SQL.
- `text` is trimmed and has 1 to 100 characters. An empty search does not call the closure.
- The condition applies to rows, totals, column summaries, and CSV exports of the table, also in relation managers and on custom pages. Counts on tabs never depend on the search box.
- The search box shows without any `.searchable()` column. A table with both does not start.
- Set the text of the empty search box with `Table::search_placeholder("Search name or code")`, 1 to 100 characters.
- Accents are up to you: fold the stored text and `text` the same way.
- The panel-wide search (`globally_searchable_columns`) keeps its own search.

A search that may fail, such as one on an index that is still loading, uses `Table::try_search_using`, whose closure returns a `laravel::Result` (since `0.4.4`):

```rust check="try_search_using,UserMessage"
table.try_search_using(|query, text| {
    let ids = index::find(text)
        .ok_or_else(|| UserMessage::new("The search is getting ready. Try again in a few minutes."))?;
    Ok(query.filter(Product::id.is_in(ids)))
})
```

An error is never shown as "No results": the list shows the text of the `UserMessage` with a button to try again, without rows, a total, or pages, and a CSV export stops with the same text. Any other error shows a general text, and its details go to the log only.

## `SelectFilter` and `.chips()` {#select-filter}

`SelectFilter::make(Column)` filters rows where a column equals the chosen value:

- **Fixed options + chips:** `.options([("vip", "Thân thiết"), ...]).chips()` renders selectable filter pills directly in the table toolbar instead of a dropdown:

{{snippet:customer-table}}

- **Relationship filter:** `SelectFilter::make(Product::category_id).label("Danh mục").relationship(Category::name)` loads up to 50 choices remotely from `_options/{resource}/{field}`, scoped by `CategoryResource::query(user)` and `can_view_any`. Add `.searchable()` to include a search input inside the dropdown.

## `TernaryFilter` for boolean columns {#ternary-filter}

`TernaryFilter::make(Product::is_visible)` creates a three-state filter (all, `true`, or `false`) on any `BoolValue` column, with customizable labels:

```rust check="TernaryFilter,label,true_label,false_label"
TernaryFilter::make(Product::is_visible)
    .label("Trên cửa hàng")
    .true_label("Đang hiện")
    .false_label("Đang ẩn")
```

## Default filters and empty parameters {#default-filters}

- Call `.default(val)` on `SelectFilter` (or `.default(bool)` on `TernaryFilter`) to emit a default value in `_schema`. When `SelectFilter` declares static `.options(..)`, `Panel::check` enforces that the default belongs to those options.
- The renderer applies defaults via the URL when first opening the table; the server **never** auto-applies defaults on `_rows` or `_export`.
- When an operator clears a filter with a default, the URL sends an empty `?filter[<name>]=` — the server treats empty values as unfiltered (no `422`) for both `SelectFilter` and `TernaryFilter` on `_rows` and `_export`.

## `DateRangeFilter` and sentence advanced filters {#date-range-and-advanced-filters}

- **`DateRangeFilter`:** filters `?filter[<name>]=YYYY-MM-DD..YYYY-MM-DD` (open-ended `from..` / `..to`, `.presets()`, and `panel.timezone` midnight conversion for `Timestamp` columns).
- **Sentence advanced filters (`.advanced_filters()`):** composes up to 10 flat `all` / `any` natural-language rules inside the **"Filters"** button (`?rules=<FilterQuery JSON>`, ≤ 2048 bytes), wrapped in one parenthesized SQL group after `Resource::query(user)` with startup sensitive-column checks.

:::cards
- tables/date-range-filter | DateRangeFilter | Inclusive from..to date range filter with quick presets and panel-timezone boundaries.
- tables/advanced-filters | Sentence advanced filters | Compose up to 10 flat all/any natural-language conditions inside the Filters button.
- guides/databases-and-search | Databases and search | Configure PostgreSQL or MySQL and index Vietnamese accent-insensitive search.
- tables/columns | Columns | Review all six column types and `.searchable()` / `.sortable()` options.
- reference/http-contract | Schema v1 and HTTP contract | Check exact `_rows` and `_options` query parameter validation rules.
:::
