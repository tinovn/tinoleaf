---
title: BulkDeleteAction
navTitle: BulkDeleteAction
groupTitle: Bulk actions
description: Transactional multi-row delete (1 to 100 records) on Rust tables, verifying query(user) scope, checking can_delete per record, and reporting skipped counts.
order: 60.3
---

`BulkDeleteAction` enables row selection checkboxes on the list table along with a **Delete selected** toolbar button and confirmation dialog. On `POST {path}/_action/{resource}/bulk_delete`, the server deduplicates `ids` (`1..=100`), verifies every key lies inside `Resource::query(user)`, runs `Resource::delete` in a single database transaction for records allowed by `can_delete`, and reports exact deleted and skipped counts.

:::showcase action-bulk-delete

## Usage {#usage}

```rust check="Table,TextColumn,EditAction,DeleteAction,BulkDeleteAction,make,label,action,bulk_action"
Table::new()
    .column(TextColumn::make(Product::name).label("Product"))
    .action(EditAction)
    .action(DeleteAction)
    .bulk_action(BulkDeleteAction)
```

## Options {#options}

### `Table::bulk_action(BulkDeleteAction)` {#bulk-action}

Enables multi-row selection on `DataTable` and emits `BulkAction::BulkDelete` in the table schema.

```rust check="Table,BulkDeleteAction,bulk_action"
Table::new().bulk_action(BulkDeleteAction)
```

### Batch bounds (`1..=100`) and `404` scope gate {#scope-and-limits}

`ids` must contain `1` to `100` unique keys (`422` when empty or over `100`). Every key is loaded through `Resource::query(user)`: if even one key is malformed or outside the user's scope, the entire request answers `404` without deleting any row.

```rust check="Resource,query"
fn query(user: &Self::User) -> laravel::db::Builder<Product> {
    let _ = user;
    Product::query()
}
```

### Per-record `can_delete` and all-or-nothing transaction {#per-row-transaction}

In-scope records denied by `can_delete(user, &record)` are skipped rather than failing the request, returning a `warning` notification detailing how many records were deleted and skipped. All permitted `Resource::delete` calls execute inside one database transaction, so a mid-batch failure (such as a `409` conflict) rolls back every delete in the batch.

```rust check="can_delete,delete"
fn can_delete(user: &Self::User, record: &Self::Model) -> bool {
    ProductPolicy::delete(user, record)
}
```

## Testing {#testing}

```rust check="post,acting_as,json,assert_ok,assert_status"
let ok = app
    .post("/admin/_action/products/bulk_delete")
    .acting_as(&admin)
    .json(serde_json::json!({ "ids": ["1", "2"] }))
    .await;
ok.assert_ok();

app.post("/admin/_action/products/bulk_delete")
    .acting_as(&admin)
    .json(serde_json::json!({ "ids": [] }))
    .await
    .assert_status(422);
```

:::cards
- actions/delete-action | DeleteAction | Single-row delete action and `409` conflict handling.
- reference/http-contract | HTTP contract & Schema v1 | Full specification of `POST {path}/_action/{resource}/bulk_delete`.
:::
