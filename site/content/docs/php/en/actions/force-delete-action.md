---
title: ForceDeleteAction
navTitle: ForceDeleteAction
groupTitle: Row actions
description: Permanently delete soft-deleted records on a PHP table behind type-name confirmation, dedicated Policy::forceDelete checks, and 409 foreign-key handling.
order: 60.26
---

`Table::forceDeleteAction()` adds a danger **Delete permanently** item to the row menu of trashed rows (`_can.trashed == true`) when `Policy::forceDelete($user, $record)` allows it. Single-row deletion always requires typing the exact record name in `ConfirmDialog kind="type-name"` before posting to `POST {path}/_action/{resource}/force_delete`.

:::showcase action-force-delete

## Usage {#usage}

```php check="Table,TextColumn,column,label,deleteAction,restoreAction,forceDeleteAction,bulkForceDeleteAction"
Table::make()
    ->column(TextColumn::make('name')->label('Product'))
    ->deleteAction()
    ->restoreAction()
    ->forceDeleteAction()
    ->bulkForceDeleteAction();
```

## Requirements & options {#options}

### Requires `SoftDeletes` on the model {#soft-delete}

Attaching `forceDeleteAction()` or `bulkForceDeleteAction()` without `SoftDeletes` on the model fails startup in `Panel::check()`:

```php check="Table,forceDeleteAction,bulkForceDeleteAction"
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

final class Product extends Model
{
    use SoftDeletes;
}
```

### Dedicated `Policy::forceDelete` method {#can-force-delete}

`forceDelete(User $user, Model $record): bool` is independent of `delete(...)` and defaults to `false` when omitted from the Policy, letting staff move items into the trash while restricting permanent erasure to senior administrators:

```php check="Table,forceDeleteAction"
// app/Policies/ProductPolicy.php
public function forceDelete(User $user, Product $product): bool
{
    return $user->is_admin;
}
```

### Safe confirmation & `409 Conflict` handling {#confirm-409}

- **Single record:** opens a `type-name` confirmation dialog (`closeOnBackdrop={false}`) that unlocks **Delete permanently** only after the exact record name is typed.
- **Bulk (`bulkForceDeleteAction()`):** always opens a danger confirmation dialog before calling `POST {path}/_action/{resource}/bulk_force_delete` with 1–100 keys.
- **Trashed records only:** the server loads only records with `deleted_at` set; a live record returns `404` (the whole batch for bulk), so a record must go to the trash before it can be deleted permanently.
- **Foreign-key restriction (`409 Conflict`):** if related records block permanent removal (`RESTRICT`), the transaction rolls back and returns `409`; the renderer displays the conflict detail in an error toast.

:::cards
- actions/restore-action | RestoreAction | Restore soft-deleted records from the trash.
- resources/soft-deletes | Soft deletes & trash | Configure `SoftDeletes`, the Trash filter, and boot checks.
:::
