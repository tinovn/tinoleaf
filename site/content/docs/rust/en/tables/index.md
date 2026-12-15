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
| `.filter(..)` | Adds a `SelectFilter` (dropdown or `.chips()`) or `TernaryFilter` above the table |
| `.default_sort(col, dir)` | Initial sort column and `SortDirection::Asc` / `Desc` (defaults to primary key descending) |
| `.per_page(u32)` | Default page size from `{10, 25, 50, 100}` (default `25`, checked by `Panel::check`) |
| `.empty_state(title, desc)` | Custom heading and optional subtitle when no rows match |
| `.action(..)` | Adds `EditAction` (`can_update`) or `DeleteAction` (`can_delete`) to each permitted row |
| `.bulk_action(..)` | Adds `BulkDeleteAction` (`can_delete` per row) for multi-row selection |
| `.export_csv(..)` | Enables CSV export in the page header and bulk toolbar via `CsvExport` (mandatory `can_export`) |
| `.import_csv(..)` | Enables the CSV import dialog with template download and row validation via `CsvImport` (mandatory `can_import`) |

:::cards
- tables/columns | Columns | Configure all six column types, secondary `.description(..)` lines, badges, and responsive breakpoints.
- tables/search-and-filters | Search and filters | Enable accent-insensitive Vietnamese search across SQLite, PostgreSQL, and MySQL, plus relationship filters, chips, and sorting.
- guides/databases-and-search | Databases and search | Inspect dialect-specific folding SQL and add indexes for large tables.
- actions | Actions | Understand row `_can` flags and transactional `bulk_delete`.
- actions/exports-and-imports | Exports and imports (CSV) | Configure `CsvExport` and `CsvImport` on `Table` with mandatory policy checks.
:::
