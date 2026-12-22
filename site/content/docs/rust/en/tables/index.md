---
title: Tables
navTitle: Overview
sectionTitle: Tables
description: Declare list tables with typed Rust columns, accent-insensitive Vietnamese search, chip and ternary filters, sorting, pagination, and row actions.
order: 50
---

`Resource::table` builds a `Table<Self::Model>` describing columns, filters, default ordering, page size, empty-state copy, and row/bulk actions. Building a table touches no database at registration time; `GET {path}/_rows/{resource}` executes the scoped query per request.

{{snippet:product-table}}

:::preview table

## Table component library {#component-library}

:::gallery tables

## Table-level methods {#table-methods}

| Method | Purpose |
| --- | --- |
| `.column(..)` | Appends a typed `TextColumn`, `MoneyColumn`, `NumberColumn`, `BadgeColumn`, `ToggleColumn`, or `DateColumn` |
| `.filter(..)` | Adds a `SelectFilter` (dropdown or `.chips()`), `TernaryFilter`, or `DateRangeFilter` above the table |
| `.advanced_filters()` | Enables the sentence-based advanced filter builder (`?rules=`, up to 10 `all`/`any` rules) derived from non-sensitive columns; extend or override via `.advanced_filter_field(..)` / `.advanced_filter_fields(..)` |
| `.tab(..)`, `.tabs(..)`, `.default_tab(..)` | Declares up to 12 `TableTab` preset tabs on the unified `PageTabs` shortcuts strip with optional async scoped `.badge()` counts |
| `.saved_views()` | Lets users save, rename, update, and delete personal or team-shared filter shortcuts on the same `PageTabs` strip (requires `Panel::saved_views`) |
| `.quick_view()` | Enables the right-side quick-view drawer (`?preview=<key>`) on the list page, reusing `infolist`, `can_view`, and `header_actions()` |
| `.default_sort(col, dir)` | Initial sort column and `SortDirection::Asc` / `Desc` (defaults to primary key descending) |
| `.reorderable(col)` | Enables drag-and-drop row ordering on an integer column (`i16`/`i32`/`i64`/`u16`/`u32`/`u64` or `Option<...>`) via `POST _records/{resource}/_reorder`; defaults `_rows` to `col ASC` then key when URL has no `sort` |
| `.before_reorder(hook)` | Runs `|ctx: ActionContext<U>, records: Vec<M>| async move { ... }` inside the reorder transaction before updating positions; return `422` (`invalid!`) to reject the entire batch |
| `.per_page(u32)` | Default page size from `{10, 25, 50, 100}` (default `25`, checked by `Panel::check`) |
| `.empty_state(title, desc)` | Custom heading and optional subtitle when no rows match |
| `.empty_action(label, url)` | Primary `<a href>` link button shown under the empty-state description when the table is genuinely empty (requires `.empty_state(..)`, 1–60 char label, safe relative URL) |
| `.action(..)` | Adds `EditAction` (`can_update`) or `DeleteAction` (`can_delete`) to each permitted row |
| `.bulk_action(..)` | Adds `BulkDeleteAction` (`can_delete` per row) for multi-row selection |
| `.export_csv(..)` | Enables CSV export in the page header and bulk toolbar via `CsvExport` (mandatory `can_export`) |
| `.import_csv(..)` | Enables the CSV import dialog with template download and row validation via `CsvImport` (mandatory `can_import`) |

## Empty-state link button (`empty_action`) {#empty-action}

Attach a primary link button below the empty-state description with `.empty_action(label, url)` on `Table<M>` (for a fixed URL) or `.empty_action(label, |parent: &M| -> Option<String>)` on a `RelationManager` (for a URL computed from the parent record). The renderer displays the button as a plain `<a href>` (full-page navigation) **only when the table is genuinely empty** — no search query, no active filter value, and not in trash mode.

Static button on a resource table:

```rust check="Table,TextColumn,empty_state,empty_action"
Table::<Product>::new()
    .column(TextColumn::make(Product::name).label("Product"))
    .empty_state("No products yet", Some("Browse categories before adding products."))
    .empty_action("View categories", "/admin/categories")
```

Parent-aware button on a relation manager in Shop (`ProductResource::relations`):

{{snippet:product-tags-empty-action}}

- **Overriding and hiding on relations:** when a relation declares `.empty_action(label, |parent| ...)`, the server evaluates it for the loaded parent record on both edit and view pages, overriding any static `Table::empty_action` on that relation's table. Returning `None` or an unsafe relative URL omits the button (and clears any static button), logging a warning once when a URL fails the safe relative URL rule.
- **Boot checks (`Panel::check`):** startup fails if `.empty_action(..)` is declared without `.empty_state(..)`, if the label is empty or exceeds `60` characters, or if a static URL fails the safe relative URL rule (starts with `/`, not `//`, no `\`, whitespace, or control characters, at most `2048` characters).

## Drag-and-drop row reordering (`reorderable`, `before_reorder`) {#reorderable}

Call `.reorderable(Model::position)` on a table backed by an integer order column (`OrderValue`: `i16`, `i32`, `i64`, `u16`, `u32`, `u64`, and `Option<...>`). When no `sort` parameter is present on the URL, `GET {path}/_rows/{resource}` orders by that column ascending, then primary key:

{{snippet:category-reorderable}}

`POST {path}/_records/{resource}/_reorder` accepts `{"keys": [...]}` (1–200 unique keys) and checks permissions and scope before writing: `can_view_any`, exact equality with all live records inside `query(user)` (up to 200), and `can_update` on every record (`403` if any row is refused; `422` if the list changed or exceeds 200). Valid requests run `.before_reorder(..)` (when configured) and write positions `1..=n` in a single transaction, returning `204`.

Add `.before_reorder(..)` to enforce domain rules before positions are saved (see Relation managers for a full example enforcing row ordering rules):

```rust check="Table,ActionContext,reorderable,before_reorder"
Table::<Category>::new()
    .reorderable(Category::position)
    .before_reorder(|_ctx: ActionContext<User>, _categories| async move {
        Ok(())
    })
```

:::cards
- tables/columns | Columns | Configure all six column types, secondary `.description(..)` lines, badges, and responsive breakpoints.
- tables/search-and-filters | Search and filters | Enable accent-insensitive Vietnamese search across SQLite, PostgreSQL, and MySQL, plus relationship filters, chips, and sorting.
- tables/shortcuts-and-tabs | Shortcuts bar and saved views | Combine preset filter tabs with async scoped badge counts and personal or team-shared shortcuts on one PageTabs strip.
- tables/quick-view | Quick-view drawer | Inspect record details, review masked fields, and run authorized actions directly on the list page.
- tables/summaries | Selection summary bar | Display scoped filtered Sum, Average, Minimum, and Maximum in the table footer and switch instantly to ticked rows.
- guides/databases-and-search | Databases and search | Inspect dialect-specific folding SQL and add indexes for large tables.
- actions | Actions | Understand row `_can` flags and transactional `bulk_delete`.
- actions/exports-and-imports | Exports and imports (CSV) | Configure `CsvExport` and `CsvImport` on `Table` with mandatory policy checks.
- resources/relation-managers | Relation managers | Reorder `has_many` child records with `.reorderable(..)` and `.before_reorder(..)`.
:::
