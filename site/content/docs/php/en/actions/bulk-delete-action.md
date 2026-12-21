---
title: BulkDeleteAction
navTitle: BulkDeleteAction
groupTitle: Bulk actions
description: Transactional multi-row delete (1 to 100 records) on PHP tables, verifying Resource::query($user) scope, checking Policy::delete per record, and reporting skipped counts.
order: 60.3
---

`Table::bulkDeleteAction()` enables row selection checkboxes on the list table along with a **Delete selected** toolbar button and confirmation dialog. On `POST {path}/_action/{resource}/bulk_delete`, the server deduplicates `ids` (`1..100`), verifies every key lies inside `Resource::query($user)`, runs deletes inside a single `DB::transaction` for records allowed by `Policy::delete`, and returns an `ActionResult` reporting exact skipped counts.

:::showcase action-bulk-delete

## Usage {#usage}

```php check="Table,TextColumn,column,label,editAction,deleteAction,bulkDeleteAction"
Table::make()
    ->column(TextColumn::make('name')->label('Product'))
    ->editAction()
    ->deleteAction()
    ->bulkDeleteAction();
```

## Options {#options}

### `Table::bulkDeleteAction` {#table-bulk-delete}

Enables multi-row selection on `DataTable` and appends `BulkActionType::Delete` to the table schema.

```php check="Table,bulkDeleteAction"
Table::make()->bulkDeleteAction();
```

### Batch bounds (`1..100`) and `404` scope gate {#scope-and-limits}

`ids` must contain `1` to `100` unique keys (`422` when empty or over `100`). Every key is loaded through `Resource::query($user)`: if even one key is non-canonical or outside the user's scope, the entire batch answers `404` without deleting any row.

```php check="Table,bulkDeleteAction"
public static function query(Authenticatable $user): Builder
{
    return Product::query();
}
```

### Per-record `Policy::delete` and all-or-nothing transaction {#per-row-transaction}

In-scope records denied by `Policy::delete($user, $record)` are skipped rather than failing the request, returning a `NotificationStatus::Warning` notification detailing how many records were deleted and skipped. All permitted `Resource::deleteRecord` calls execute inside one `DB::transaction`, so a mid-batch failure (such as a `409` conflict) rolls back every delete in the batch.

```php check="NotificationStatus"
// app/Policies/ProductPolicy.php
public function delete(User $user, Product $product): bool
{
    return $user->is_admin;
}
```

## Testing {#testing}

```php check="Json,ActionResult,ValidationError"
$ok = $this->actingAs($admin)
    ->postJson('/admin/_action/products/bulk_delete', ['ids' => ['1', '2']])
    ->assertOk();
Json::decode(ActionResult::class, $ok->getContent());

$invalid = $this->actingAs($admin)
    ->postJson('/admin/_action/products/bulk_delete', ['ids' => []])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $invalid->getContent());
```

:::cards
- actions/delete-action | DeleteAction | Single-row delete action and `409` conflict handling.
- reference/http-contract | HTTP contract & Schema v1 | Full specification of `POST {path}/_action/{resource}/bulk_delete`.
:::
