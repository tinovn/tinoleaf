---
title: Customizing tables
navTitle: Customizing tables
groupTitle: Guides
description: Enable the right-side table customizer drawer in Rust for per-user column visibility, drag-and-drop column order, and row density.
order: 53
---

Tinoleaf lets each signed-in user toggle columns, reorder columns by pointer drag or keyboard (`Space` + `↑`/`↓`), and switch row density (**Comfortable** or **Compact**) from the **Customize table** drawer.

## Enable customization on `Table` {#enable-table-customization}

Call `.customizable()` (default **Comfortable** density) or `.customizable_compact()` (default **Compact** density) on `Table<M>`, and list columns that start hidden with `.default_hidden([...])`:

{{snippet:order-table-customizable}}

- **Pinned columns (`locked_columns`):** by default Tinoleaf pins the first non-image declared column (or the first column when all columns are images) so users cannot hide every column. Override the pinned list with `.locked_columns(["code", "customer.name"])`.
- **Boot checks (`Panel::check`):** startup fails if `.default_hidden(..)` or `.locked_columns(..)` is used without `.customizable()`, names a column not declared on the table, repeats a column name, overlaps pinned and default-hidden columns, or exceeds 64 columns.

## Persist preferences per user on the server {#persist-per-user}

Without server persistence, preferences fall back automatically to browser `localStorage`. To sync preferences across browsers and devices per `(panel_id, user_id, table_key)`, enable `.table_preferences()` on the `Panel` and add a migration for `tinoleaf_table_preferences`:

```rust check="Panel,table_preferences"
Panel::make("admin")
    .table_preferences()
```

```rust check="table_preferences,create_table"
use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tinoleaf::table_preferences::create_table(tx).await
}
```

> [!NOTE]
> `GET|PUT|DELETE {path}/_table-preferences/{table_key}` is strictly isolated by `(panel_id, user_id, table_key)` from the authenticated session (never accepting a client `user_id`), enforces `can_view_any` before validation, caps request bodies at 16 KB, and rate-limits `PUT` to 30 requests per minute per user. Removed columns from older deployments are filtered out silently on `GET`.

:::cards
- tables/columns | Columns | Declare typed columns and responsive breakpoints.
- getting-started/installation | Installation | Optional Tinoleaf database migrations.
:::
