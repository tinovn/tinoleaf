---
title: Customizing tables
navTitle: Customizing tables
groupTitle: Guides
description: Enable the right-side table customizer drawer in Laravel PHP for per-user column visibility, drag-and-drop column order, and row density.
order: 53
---

Tinoleaf lets each signed-in user toggle columns, reorder columns by pointer drag or keyboard (`Space` + `↑`/`↓`), and switch row density (**Comfortable** or **Compact**) from the **Customize table** drawer.

## Enable customization on `Table` {#enable-table-customization}

Call `->customizable()` (default **Comfortable** density) or `->customizableCompact()` (default **Compact** density) on `Tinoleaf\Tables\Table`, and list columns that start hidden with `->defaultHidden(...)`:

{{php-snippet:order-table-customizable}}

- **Pinned columns (`lockedColumns`):** by default Tinoleaf pins the first non-image declared column (or the first column when all columns are images) so users cannot hide every column. Override the pinned list with `->lockedColumns('code', 'customer.name')`.
- **Boot checks (`Panel::check`):** startup fails if `->defaultHidden(..)` or `->lockedColumns(..)` is used without `->customizable()`, names an undeclared column, repeats a column name, overlaps pinned and default-hidden columns, or exceeds 64 columns.

## Persist preferences per user on the server {#persist-per-user}

Without server persistence, preferences fall back automatically to browser `localStorage`. To sync preferences across browsers per `(panel_id, user_id, table_key)`, call `->tablePreferences()` on the `Panel` and run `php artisan migrate` (the `tinovn/tinoleaf` package auto-registers the `tinoleaf_table_preferences` migration via `TinoleafMigrations::createTablePreferencesTable()`):

```php check="tablePreferences"
$panel->tablePreferences();
```

> [!NOTE]
> `GET|PUT|DELETE {path}/_table-preferences/{table_key}` is strictly isolated by `(panel_id, user_id, table_key)` from the authenticated session (never accepting a client `user_id`), enforces `canViewAny` before validation, caps request bodies at 16 KB, and rate-limits `PUT` to 30 requests per minute per user. Removed columns from older deployments are filtered out silently on `GET`.

:::cards
- tables/columns | Columns | Declare column builders and responsive breakpoints.
- getting-started/installation | Installation | Run package migrations for `tinovn/tinoleaf`.
:::
