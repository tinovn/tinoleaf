---
title: BulkDeleteAction
navTitle: BulkDeleteAction
groupTitle: Bulk actions
description: Transactional multi-row delete (1 to 100 records) on Go tables, verifying Query(ctx, user) scope, checking CanDelete per record, and reporting skipped counts.
order: 60.3
---

`Table.BulkDeleteAction()` enables row selection checkboxes on the list table along with a **Delete selected** toolbar button and confirmation dialog. On `POST {path}/_action/{resource}/bulk_delete`, the server deduplicates `ids` (`1..100`), verifies every key lies inside `Resource.Query(ctx, user)`, runs deletes inside a single `db.Transaction` for records allowed by `CanDelete`, and returns an `ActionResult` reporting exact skipped counts.

:::showcase action-bulk-delete

## Usage {#usage}

```go check="NewTable,NewTextColumn,Column,Label,EditAction,DeleteAction,BulkDeleteAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Product")).
	EditAction().
	DeleteAction().
	BulkDeleteAction()
```

## Options {#options}

### `Table.BulkDeleteAction` {#table-bulk-delete}

Enables multi-row selection on `DataTable` and appends `schema.BulkAction{Type: schema.BulkActionDelete}` to the table schema.

```go check="NewTable,BulkDeleteAction"
tinoleaf.NewTable().BulkDeleteAction()
```

### Batch bounds (`1..100`) and `404` scope gate {#scope-and-limits}

`ids` must contain `1` to `100` unique keys (`422` when empty or over `100`). Every key is loaded through `Resource.Query(ctx, user)`: if even one key is non-canonical or outside the user's scope, the entire batch answers `404` without deleting any row.

```go check="Query"
Query: func(ctx context.Context, user *models.User) *model.Builder[models.Product] {
	return model.Query[models.Product]()
},
```

### Per-record `CanDelete` and all-or-nothing transaction {#per-row-transaction}

In-scope records denied by `CanDelete(record)` are skipped rather than failing the request, returning a `warning` notification detailing how many records were deleted and skipped. All permitted `Resource.Delete` (or `model.Delete`) calls execute inside one `db.Transaction`, so a mid-batch failure (such as a `409` conflict) rolls back every delete in the batch.

```go check="CanDelete"
CanDelete: func(record *models.Product) auth.Ability[models.User] {
	return policies.CanDeleteProduct(record)
},
```

## Testing {#testing}

```go check="ActingAs,PostJSON,AssertOK,AssertStatus"
admin := client.ActingAs(adminUser)
admin.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{"1", "2"}}).AssertOK()
admin.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{}}).AssertStatus(422)
```

:::cards
- actions/delete-action | DeleteAction | Single-row delete action and `409` conflict handling.
- reference/http-contract | HTTP contract & Schema v1 | Full specification of `POST {path}/_action/{resource}/bulk_delete`.
:::
