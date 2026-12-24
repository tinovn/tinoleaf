---
title: Soft deletes & trash
navTitle: Soft deletes & trash
description: Enable the soft-delete lifecycle with deleted_at on a Rust Resource, separate can_restore / can_force_delete policies, and the ?trashed=with|only filter.
order: 34.5
---

Soft deletes keep removed rows in the database with a nullable timestamp column (`deleted_at: Option<Timestamp>`), hide them from default lists, relationship pickers, and table widgets, and let authorized users browse the trash, restore records, or delete them permanently.

## Declare the soft-delete column on Resource {#declare}

Because `laravel-rust` models do not attach an implicit global `WHERE deleted_at IS NULL` scope, return the typed column from `Resource::soft_delete_column()` so Tinoleaf emits `table.soft_deletes` and excludes trashed rows on every default read path:

```rust check="Resource,Column,Timestamp,soft_delete_column,can_restore,can_force_delete,deleted_at"
fn soft_delete_column() -> Option<Column<Self::Model, Option<Timestamp>>> {
    Some(SoftProduct::deleted_at)
}

fn can_restore(user: &Self::User, _record: &Self::Model) -> bool {
    user.role == "admin"
}

fn can_force_delete(user: &Self::User, _record: &Self::Model) -> bool {
    user.role == "admin"
}
```

Resources that do not override `soft_delete_column()` default to `None` and continue to hard-delete as in `0.1.0`. Both `can_restore` and `can_force_delete` default to `false` (deny by default until explicitly granted).

## Attach trash actions to the table {#table-actions}

Attach the four built-in actions (`RestoreAction`, `ForceDeleteAction`, `BulkRestoreAction`, and `BulkForceDeleteAction`) alongside `EditAction`, `DeleteAction`, and `BulkDeleteAction`:

```rust check="Table,TextColumn,EditAction,DeleteAction,RestoreAction,ForceDeleteAction,BulkDeleteAction,BulkRestoreAction,BulkForceDeleteAction,make,label,action,bulk_action"
Table::new()
    .column(TextColumn::make(SoftProduct::name).label("Product"))
    .action(EditAction)
    .action(DeleteAction)
    .action(RestoreAction)
    .action(ForceDeleteAction)
    .bulk_action(BulkDeleteAction)
    .bulk_action(BulkRestoreAction)
    .bulk_action(BulkForceDeleteAction)
```

> [!WARNING]
> `Panel::check` validates this at boot: attaching any of the four trash actions without implementing `soft_delete_column()` stops application startup with an actionable error message.

## Interface behavior & HTTP contract {#ui-http}

| Area | Behavior when `soft_deletes` is enabled |
| --- | --- |
| **Trash** filter | Added automatically to the filter bar with 3 modes: **Trash: default** (hide trashed), **With trashed** (`?trashed=with`), and **Only trashed** (`?trashed=only`) |
| `GET _rows/{slug}` | Filters `deleted_at IS NULL` by default; unknown `trashed` values or using `trashed=with\|only` on a non-soft-delete resource returns `422` |
| `_options` & `TableWidget` | Always exclude soft-deleted rows so trashed records cannot be picked in new relationships |
| Trashed rows (`_can.trashed`) | Display a **Trashed** badge, hide **Edit** and **Delete**, and expose **Restore** and **Delete permanently** gated by `_can.restore` and `_can.force_delete` |
| View & Edit pages (`page.trashed`) | Render a warning banner (`"This record is in the trash."`) at the top of the page with a **Restore** button when allowed. The Edit page can only be read: its fields are locked and it has no save button |
| Relations of a record in the trash | Read only. Adding, editing, deleting, sorting, attaching, or detaching a child answers `409` with a message to restore the parent first |
| `DELETE _records/{slug}/{key}` | Soft-deletes active records behind a standard confirmation dialog; returns `404` if the record is already trashed |
| `POST _action/{slug}/restore` & `bulk_restore` | Loads trashed records through `query(user)`, checks `can_restore` inside a single transaction, and clears `deleted_at` |
| `POST _action/{slug}/force_delete` & `bulk_force_delete` | Loads only trashed records (a live record returns `404`), checks `can_force_delete`, requires typing the exact record name for single-row deletion, and removes rows permanently (`409 Conflict` on foreign-key restrictions, with nothing deleted) |
| Custom actions | Run only on live records: a trashed record returns `404`, and a trashed row has every `_can.actions` entry `false` |

With soft deletes on, Tinoleaf sets `deleted_at` itself on **Delete**; your `Resource::delete` is called only by **Delete permanently**. `make:tinoleaf-resource --generate` on a model with `deleted_at: Option<Timestamp>` writes `soft_delete_column()`, the four trash actions and the `restore` and `force_delete` policy abilities (both `false` with a `TODO(tinoleaf)`).

## Database `UNIQUE` constraint note {#unique-index}

Standard database `UNIQUE` indexes (such as `products.sku`) still cover soft-deleted rows. Because `laravel-rust`'s `unique(...)` validation rule checks the full table, creating a duplicate SKU returns a clean field-level `422` instead of a database `500`. If your domain needs to reuse unique values from trashed records, add a partial unique index (`WHERE deleted_at IS NULL`) on PostgreSQL or rename the value before soft-deleting.

:::cards
- actions/restore-action | RestoreAction | Restore individual or selected rows from the trash.
- actions/force-delete-action | ForceDeleteAction | Permanently delete records behind type-name confirmation and 409 handling.
- resources/authorization | Authorization | All seven resource policy checks when soft deletes are enabled.
:::
