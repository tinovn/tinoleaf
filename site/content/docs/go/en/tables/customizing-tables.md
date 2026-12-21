---
title: Customizing tables
navTitle: Customizing tables
groupTitle: Guides
description: Enable the right-side table customizer drawer in Go for per-user column visibility, drag-and-drop column order, and row density.
order: 53
---

Tinoleaf lets each signed-in user toggle columns, reorder columns by pointer drag or keyboard (`Space` + `↑`/`↓`), and switch row density (**Comfortable** or **Compact**) from the **Customize table** drawer.

## Enable customization on `Table` {#enable-table-customization}

Call `.Customizable()` (default **Comfortable** density) or `.CustomizableCompact()` (default **Compact** density) on `*tinoleaf.Table`, and list columns that start hidden with `.DefaultHidden(...)`:

{{go-snippet:order-table-customizable}}

- **Pinned columns (`LockedColumns`):** by default Tinoleaf pins the first non-image declared column (or the first column when all columns are images) so users cannot hide every column. Override the pinned list with `.LockedColumns("code", "customer.name")`.
- **Boot checks:** startup fails if `.DefaultHidden(..)` or `.LockedColumns(..)` is used without `.Customizable()`, names an undeclared column, repeats a column name, overlaps pinned and default-hidden columns, or exceeds 64 columns.

## Persist preferences per user on the server {#persist-per-user}

Without server persistence, preferences fall back automatically to browser `localStorage`. To sync preferences across browsers per `(panel_id, user_id, table_key)`, call `.TablePreferences()` on the `Panel` and register `tinoleaf.CreateTablePreferencesTable` in your migrations:

```go check="NewPanel,TablePreferences"
panel := tinoleaf.NewPanel[models.User]("admin").
    TablePreferences()
```

```go check="CreateTablePreferencesTable"
var All = []db.Migration{
    {Name: "2026_12_22_000001_create_tinoleaf_table_preferences_table", Run: tinoleaf.CreateTablePreferencesTable},
}
```

> [!NOTE]
> `GET|PUT|DELETE {path}/_table-preferences/{table_key}` is strictly isolated by `(panel_id, user_id, table_key)` from the authenticated session (never accepting a client `user_id`), enforces `CanViewAny` before validation, caps request bodies at 16 KB, and rate-limits `PUT` to 30 requests per minute per user. Removed columns from older deployments are filtered out silently on `GET`.

:::cards
- tables/columns | Columns | Declare typed columns and responsive breakpoints.
- getting-started/installation | Installation | Optional Tinoleaf database migrations.
:::
