---
title: RestoreAction
navTitle: RestoreAction
groupTitle: Row actions
description: Restore soft-deleted records individually or in bulk on a Rust table, hidden automatically on active rows or when can_restore denies.
order: 60.25
---

`RestoreAction` adds a **Restore** item to the row menu for soft-deleted rows (`_can.trashed == true`) permitted by `Resource::can_restore`. Pair it with `BulkRestoreAction` to restore 1–100 trashed rows in a single transaction via `POST {path}/_action/{resource}/restore` and `bulk_restore`.

:::showcase action-restore

## Usage {#usage}

```rust check="Table,TextColumn,EditAction,DeleteAction,RestoreAction,BulkRestoreAction,make,label,action,bulk_action"
Table::new()
    .column(TextColumn::make(SoftProduct::name).label("Product"))
    .action(EditAction)
    .action(DeleteAction)
    .action(RestoreAction)
    .bulk_action(BulkRestoreAction)
```

## Requirements & options {#options}

### Requires `Resource::soft_delete_column` {#soft-delete-column}

Attaching `RestoreAction` or `BulkRestoreAction` requires implementing `soft_delete_column()`. Otherwise `Panel::check` stops startup immediately with a fix-it message:

```rust check="Column,Timestamp,soft_delete_column,deleted_at"
fn soft_delete_column() -> Option<Column<Self::Model, Option<Timestamp>>> {
    Some(SoftProduct::deleted_at)
}
```

### Dedicated `Resource::can_restore` check {#can-restore}

`can_restore` defaults to `false`. When granted, the renderer shows **Restore** in the row menu of trashed records, **Restore selected** in the bulk bar, and the **Restore** button inside the warning banner on View and Edit pages.

```rust check="can_restore"
fn can_restore(user: &Self::User, _record: &Self::Model) -> bool {
    user.role == "admin"
}
```

## HTTP contract {#http}

- `POST {path}/_action/{resource}/restore` with `{"key": "15"}`: checks `can_view_any`, loads the trashed record through `query(user)` (`404` if active or out of scope), checks `can_restore` (`403` on denial), clears `deleted_at` inside a transaction, and returns `ActionResult`.
- `POST {path}/_action/{resource}/bulk_restore` with `{"ids": ["15", "16"]}` (1–100 keys): evaluates `can_restore` per row inside one transaction and reports restored and skipped counts.

:::cards
- actions/force-delete-action | ForceDeleteAction | Permanently delete trashed records behind type-name confirmation.
- resources/soft-deletes | Soft deletes & trash | Full guide to deleted_at, the Trash filter, and UNIQUE constraints.
:::
