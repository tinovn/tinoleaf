---
title: DeleteAction
navTitle: DeleteAction
groupTitle: Row actions
description: Single-row delete action with a confirmation dialog on Rust tables, hidden when denied by Resource::can_delete and supporting 409 conflict messages.
order: 60.2
---

`DeleteAction` adds a danger-toned **Delete** item to each row's action menu when `Resource::can_delete` permits that record. Clicking it opens a `ConfirmDialog` naming the record before sending `DELETE {path}/_records/{resource}/{key}`.

:::showcase action-delete

## Usage {#usage}

```rust check="Table,TextColumn,EditAction,DeleteAction,make,label,action"
Table::new()
    .column(TextColumn::make(Category::name).label("Category"))
    .action(EditAction)
    .action(DeleteAction)
```

## Options {#options}

### `Table::action(DeleteAction)` {#table-action}

Attaches the single-record delete action to `Table<M>`. Rows with `_can.delete == false` omit the delete entry automatically.

```rust check="Table,DeleteAction,action"
Table::new().action(DeleteAction)
```

### `Resource::can_delete` {#can-delete}

Evaluates delete permission per record, controlling both `_can.delete` in row responses and `DELETE {path}/_records/{resource}/{key}` (`403` when denied, `404` when outside `query(user)`).

```rust check="CategoryPolicy,delete"
fn can_delete(user: &Self::User, record: &Self::Model) -> bool {
    CategoryPolicy::delete(user, record)
}
```

### `Resource::delete` and `409` conflict guards {#delete-handler}

Deletes the authorized record (returning `204 No Content`). Guard dependent records and return `laravel::abort_with(409, "...")` to surface a user-friendly message in the panel:

{{snippet:category-delete}}

## Testing {#testing}

```rust check="delete,acting_as,assert_status"
app.delete("/admin/_records/products/1")
    .acting_as(&viewer)
    .await
    .assert_status(403);

app.delete("/admin/_records/products/1")
    .acting_as(&admin)
    .await
    .assert_status(204);
```

:::cards
- actions/bulk-delete-action | BulkDeleteAction | Multi-row transactional delete with per-record policy checks.
- resources/authorization | Authorization | All five mandatory permission methods on `Resource`.
:::
