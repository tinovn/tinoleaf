---
title: ForceDeleteAction
navTitle: ForceDeleteAction
groupTitle: Row actions
description: Permanently delete soft-deleted records on a Rust table behind type-name confirmation, dedicated can_force_delete checks, and 409 foreign-key handling.
order: 60.26
---

`ForceDeleteAction` adds a danger **Delete permanently** item to the row menu of trashed rows (`_can.trashed == true`) when `Resource::can_force_delete` allows it. Single-row deletion always requires typing the exact record name in `ConfirmDialog kind="type-name"` before posting to `POST {path}/_action/{resource}/force_delete`.

:::showcase action-force-delete

## Usage {#usage}

```rust check="Table,TextColumn,DeleteAction,RestoreAction,ForceDeleteAction,BulkForceDeleteAction,make,label,action,bulk_action"
Table::new()
    .column(TextColumn::make(SoftProduct::name).label("Product"))
    .action(DeleteAction)
    .action(RestoreAction)
    .action(ForceDeleteAction)
    .bulk_action(BulkForceDeleteAction)
```

## Requirements & options {#options}

### Requires `Resource::soft_delete_column` {#soft-delete-column}

Attaching `ForceDeleteAction` or `BulkForceDeleteAction` without declaring `soft_delete_column()` fails `Panel::check` at boot:

```rust check="Column,Timestamp,soft_delete_column,deleted_at"
fn soft_delete_column() -> Option<Column<Self::Model, Option<Timestamp>>> {
    Some(SoftProduct::deleted_at)
}
```

### Dedicated `Resource::can_force_delete` check {#can-force-delete}

`can_force_delete` is separate from `can_delete` and defaults to `false`, so staff can move items to the trash while only senior administrators can erase them permanently:

```rust check="can_force_delete"
fn can_force_delete(user: &Self::User, _record: &Self::Model) -> bool {
    user.role == "admin"
}
```

### Safe confirmation & `409 Conflict` handling {#confirm-409}

- **Single record:** opens a `type-name` confirmation dialog (`closeOnBackdrop={false}`) that unlocks **Delete permanently** only after the exact record name is typed.
- **Bulk (`BulkForceDeleteAction`):** always opens a danger confirmation dialog before calling `POST {path}/_action/{resource}/bulk_force_delete` with 1–100 keys.
- **Trashed records only:** the server loads only records with `deleted_at` set; a live record returns `404` (the whole batch for bulk), so a record must go to the trash before it can be deleted permanently.
- **Foreign-key restriction (`409 Conflict`):** if related records block permanent removal (`RESTRICT`), the transaction rolls back and returns `409`; the renderer displays the conflict message clearly in an error toast.

:::cards
- actions/restore-action | RestoreAction | Restore soft-deleted records from the trash.
- resources/soft-deletes | Soft deletes & trash | Configure deleted_at, the Trash filter, and boot checks.
:::
