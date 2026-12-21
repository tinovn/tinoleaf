---
title: DeleteAction
navTitle: DeleteAction
groupTitle: Row actions
description: Single-row delete action with a confirmation dialog on PHP tables, hidden when denied by Policy::delete and supporting 409 conflict messages.
order: 60.2
---

`Table::deleteAction()` adds a danger-toned **Delete** item to each row's action menu when `Policy::delete($user, $record)` permits that record. Clicking it opens a `ConfirmDialog` naming the record before sending `DELETE {path}/_records/{resource}/{key}`.

:::showcase action-delete

## Usage {#usage}

```php check="Table,TextColumn,column,label,editAction,deleteAction"
Table::make()
    ->column(TextColumn::make('name')->label('Category'))
    ->editAction()
    ->deleteAction();
```

## Options {#options}

### `Table::deleteAction` {#table-delete-action}

Appends `RowActionType::Delete` to `Table`. Rows with `_can.delete == false` omit the delete entry automatically.

```php check="Table,deleteAction"
Table::make()->deleteAction();
```

### `Policy::delete` {#can-delete}

`CategoryPolicy::delete(User $user, Category $record): bool` is evaluated per record, controlling both `_can.delete` in row responses and `DELETE {path}/_records/{resource}/{key}` (`403` when denied, `404` when outside `Resource::query($user)`).

```php check="Table,deleteAction"
// app/Policies/CategoryPolicy.php
public function delete(User $user, Category $category): bool
{
    return $user->is_admin;
}

// Inside CategoryResource::table(Table $table)
$table->deleteAction();
```

### `Resource::deleteRecord` and `409` conflict guards {#delete-handler}

By default, `Resource::deleteRecord` calls `$record->delete()` on the Eloquent model so model events and observers run (answering `204 No Content`). Override `deleteRecord` to check dependent records and throw a descriptive `409` HTTP exception:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/CategoryResource.php" check="Table,deleteAction"
use App\Models\Category;
use App\Models\Product;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

public static function deleteRecord(Model $record, Authenticatable $user): void
{
    /** @var Category $record */
    $products = Product::query()->where('category_id', $record->id)->count();
    if ($products > 0) {
        throw new ConflictHttpException(
            "Category {$record->name} still has {$products} products: move them before deleting."
        );
    }

    $record->delete();
}
```

## Testing {#testing}

```php check="Json,Error"
$forbidden = $this->actingAs($viewer)->deleteJson('/admin/_records/products/1')->assertForbidden();
Json::decode(Error::class, $forbidden->getContent());

$this->actingAs($admin)->deleteJson('/admin/_records/products/3')->assertNoContent();
```

:::cards
- actions/bulk-delete-action | BulkDeleteAction | Multi-row transactional delete with per-record policy checks.
- resources/authorization | Authorization | All five mandatory Laravel Policy methods on every `Resource`.
:::
