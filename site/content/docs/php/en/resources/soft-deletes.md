---
title: Soft deletes and trash
navTitle: Soft deletes & trash
description: Enable soft-delete lifecycle automatically when an Eloquent model uses SoftDeletes, add restore and forceDelete Policy checks, and filter with ?trashed=with|only.
order: 34.5
---

Soft deletes keep removed rows in the table via `deleted_at`, hiding them from default lists, relationship pickers, and `TableWidget` while letting authorized users filter trashed rows, restore them, or permanently delete them.

## Auto-detection from Eloquent `SoftDeletes` {#setup}

`Resource::softDeleteColumn()` automatically detects `Illuminate\Database\Eloquent\SoftDeletes` on `$model`. Add the trait to your model and implement `restore()` and `forceDelete()` on its Policy:

```php file="app/Models/Product.php" check="Model,SoftDeletes"
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

final class Product extends Model
{
    use SoftDeletes;
}
```

```php file="app/Policies/ProductPolicy.php" check="Authenticatable"
final class ProductPolicy
{
    public function viewAny(User $user): bool { return (bool) $user->is_admin; }
    public function view(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function create(User $user): bool { return (bool) $user->is_admin; }
    public function update(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function delete(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function restore(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function forceDelete(User $user, Product $product): bool { return (bool) $user->is_admin; }
}
```

If `restore` or `forceDelete` is omitted from the Policy, Tinoleaf denies (`false`) by default.

## Attach trash actions to the table {#table-actions}

Attach the four built-in trash methods on `Table`: `restoreAction()`, `forceDeleteAction()`, `bulkRestoreAction()`, and `bulkForceDeleteAction()`:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Table,TextColumn"
Table::make()
    ->column(TextColumn::make('name')->label('Product'))
    ->editAction()
    ->deleteAction()
    ->restoreAction()
    ->forceDeleteAction()
    ->bulkDeleteAction()
    ->bulkRestoreAction()
    ->bulkForceDeleteAction();
```

> [!WARNING]
> `Panel::check()` fails at `boot()` if a table attaches any trash action while `$model` does not use the `SoftDeletes` trait.

## UI and HTTP contract behavior {#ui-http}

| Feature | Behavior when `$model` uses `SoftDeletes` |
| --- | --- |
| **Trash** filter | Added automatically with three states: **Default** (active rows), **With trashed** (`?trashed=with`), and **Only trashed** (`?trashed=only`) |
| `GET _rows/{slug}` | Returns only `deleted_at IS NULL` rows by default; invalid `trashed` values or using `trashed` on non-soft-delete resources returns `422` |
| `_options` and `TableWidget` | Always exclude soft-deleted records |
| Trashed rows (`_can.trashed`) | Display a **Trashed** badge, hide standard Edit/Delete buttons, and show **Restore** / **Force delete** per `_can.restore` and `_can.force_delete` |
| View and Edit pages (`page.trashed`) | Show a warning banner with a **Restore** button when authorized. The Edit page can only be read: its fields are locked and it has no save button |
| Relations of a record in the trash | Read only. Adding, editing, deleting, sorting, attaching, or detaching a child answers `409` with a message to restore the parent first |
| `DELETE _records/{slug}/{key}` | Soft-deletes active rows (`$record->delete()`); already-trashed rows return `404` |
| `POST _action/{slug}/restore` & `bulk_restore` | Loads trashed rows via `query($user)->onlyTrashed()`, checks `Policy::restore` inside a transaction, and calls `$record->restore()` |
| `POST _action/{slug}/force_delete` & `bulk_force_delete` | Accepts only trashed rows (`404` on active rows), checks `Policy::forceDelete`, requires type-name confirmation for single deletes, calls `$record->forceDelete()`; foreign-key conflicts roll back and return `409 Conflict` |
| Custom actions | Run only on active rows (`404` on trashed rows, and all `_can.actions` flags are `false`) |

## Database `UNIQUE` index note {#unique-index}

Standard `UNIQUE` indexes (such as `products.sku`) include soft-deleted rows. `Rule::unique('products', 'sku')` checks the whole table and returns a clean `422` field error instead of a `500` database error. If you need to reuse deleted values, use a partial unique index (`WHERE deleted_at IS NULL`) on PostgreSQL or suffix values before soft-deleting.

:::cards
- actions/restore-action | RestoreAction | Restore single or multiple rows from the trash.
- actions/force-delete-action | ForceDeleteAction | Permanently delete trashed records with type-name confirmation and `409` handling.
- resources/authorization | Resource authorization | All seven Laravel Policy methods when `SoftDeletes` is enabled.
:::
