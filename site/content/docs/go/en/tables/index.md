---
title: Tables
navTitle: Overview
sectionTitle: Tables
description: Declare list tables in Go with typed field-pointer columns, accent-insensitive Vietnamese search on SQLite, PostgreSQL, and MySQL, chip and ternary filters, sorting, pagination, and actions.
order: 50
---

`Resource.Table` receives a prototype `*M` pointer and returns a `*tinoleaf.Table` describing columns, filters, default ordering, page size, empty-state copy, and row/bulk actions. `GET {path}/_rows/{resource}` executes the scoped query on each request.

{{go-snippet:product-table}}

:::preview table

## Table component library {#component-library}

:::gallery tables

## Table-level methods {#table-methods}

| Method | Purpose |
| --- | --- |
| `.Column(..)` | Appends `NewTextColumn`, `NewMoneyColumn`, `NewNumberColumn`, `NewBadgeColumn`, `NewToggleColumn`, or `NewDateColumn` |
| `.Filter(..)` | Adds `NewSelectFilter` (dropdown or `.Chips()`) or `NewTernaryFilter` above the table |
| `.DefaultSort(&p.Col, dir)` | Initial sort column and `tinoleaf.Asc` / `tinoleaf.Desc` (defaults to primary key descending) |
| `.PerPage(int)` | Default page size from `{10, 25, 50, 100}` (default `25`, checked at boot) |
| `.EmptyState(title, desc)` | Custom heading and subtitle when no rows match |
| `.EditAction()`, `.DeleteAction()` | Enables row edit (`CanUpdate`) and single-row delete (`CanDelete`) buttons |
| `.BulkDeleteAction()` | Enables multi-row transactional deletion (`CanDelete` per row) |
| `.ExportCSV(..)` | Enables CSV export in the page header and bulk toolbar via `NewCSVExport` (mandatory `CanExport`) |
| `.ImportCSV(..)` | Enables the CSV import dialog with template download and row validation via `NewCSVImport` (mandatory `CanImport`) |

:::cards
- tables/columns | Columns | Configure all six Go column types, secondary `.Description(..)` lines, badges, and breakpoints.
- tables/search-and-filters | Search and filters | Enable accent-insensitive Vietnamese search across SQLite, PostgreSQL, and MySQL, plus relationship filters, chips, and sorting.
- guides/databases-and-search | Databases and search | Inspect dialect-specific folding SQL and add indexes for large tables.
- tables/sqlitefold | SQLite accent folding | Learn how `go/sqlitefold` and `go/fold` accelerate Vietnamese search on SQLite.
- actions | Actions | Understand row `_can` flags and transactional `bulk_delete`.
- actions/exports-and-imports | Exports and imports (CSV) | Configure `NewCSVExport` and `NewCSVImport` on `*tinoleaf.Table` with mandatory abilities.
:::
