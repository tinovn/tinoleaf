---
title: RestoreAction
navTitle: RestoreAction
groupTitle: Row actions
description: Restore soft-deleted records individually or in bulk on a PHP table, hidden automatically on active rows or when Policy::restore denies.
order: 60.25
---

`Table::restoreAction()` adds a **Restore** item to the row menu for soft-deleted rows (`_can.trashed == true`) permitted by `Policy::restore($user, $record)`. Pair it with `->bulkRestoreAction()` to restore 1–100 trashed rows inside one transaction via `POST {path}/_action/{resource}/restore` and `bulk_restore`.

:::showcase action-restore

## Usage {#usage}

```php check="Table,TextColumn,column,label,editAction,deleteAction,restoreAction,bulkRestoreAction"
Table::make()
    ->column(TextColumn::make('name')->label('Product'))
    ->editAction()
    ->deleteAction()
    ->restoreAction()
    ->bulkRestoreAction();
```

## Requirements & options {#options}

### Requires `SoftDeletes` on the model {#soft-delete}

Attaching `restoreAction()` or `bulkRestoreAction()` requires the resource's Eloquent model to use `Illuminate\Database\Eloquent\SoftDeletes` (auto-detected by `Resource::softDeleteColumn()`). Without `SoftDeletes`, `Panel::check()` stops startup with a clear error:

```php check="Table,restoreAction,bulkRestoreAction"
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

final class Product extends Model
{
    use SoftDeletes;
}
```

### Dedicated `Policy::restore` method {#can-restore}

When the Policy omits `restore(User $user, Model $record): bool`, restoring is denied by default (`false`). Once allowed, the renderer displays **Restore** in the row menu of trashed rows, **Restore selected** in the bulk selection bar, and the **Restore** button on the trashed View/Edit banner.

```php check="Table,restoreAction"
// app/Policies/ProductPolicy.php
public function restore(User $user, Product $product): bool
{
    return $user->is_admin;
}
```

## HTTP contract {#http}

- `POST {path}/_action/{resource}/restore` with `{"key": "15"}`: checks `Policy::viewAny`, loads the trashed record through `Resource::query($user)` (`404` if active or out of scope), checks `Policy::restore` (`403` on denial), calls `$record->restore()` inside a transaction, and returns `ActionResult`.
- `POST {path}/_action/{resource}/bulk_restore` with `{"ids": ["15", "16"]}` (1–100 keys): evaluates `Policy::restore` per row inside one transaction and reports restored and skipped counts.

:::cards
- actions/force-delete-action | ForceDeleteAction | Permanently delete trashed records behind type-name confirmation.
- resources/soft-deletes | Soft deletes & trash | Full guide to `SoftDeletes`, the Trash filter, and `UNIQUE` constraints.
:::
