---
title: DeleteAction
navTitle: DeleteAction
groupTitle: Row actions
description: Single-row delete action with a confirmation dialog on Go tables, hidden when denied by Resource.CanDelete and supporting 409 conflict messages.
order: 60.2
---

`Table.DeleteAction()` adds a danger-toned **Delete** item to each row's action menu when `Resource.CanDelete(record)` permits that record. Clicking it opens a `ConfirmDialog` naming the record before sending `DELETE {path}/_records/{resource}/{key}`.

:::showcase action-delete

## Usage {#usage}

```go check="NewTable,NewTextColumn,Column,Label,EditAction,DeleteAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&c.Name).Label("Category")).
	EditAction().
	DeleteAction()
```

## Options {#options}

### `Table.DeleteAction` {#table-delete-action}

Appends `schema.RowAction{Type: schema.RowActionDelete}` to `*tinoleaf.Table`. Rows with `_can.delete == false` omit the delete entry automatically.

```go check="NewTable,DeleteAction"
tinoleaf.NewTable().DeleteAction()
```

### `Resource.CanDelete` {#can-delete}

Returns an `auth.Ability[U]` evaluated per record, controlling both `_can.delete` in row responses and `DELETE {path}/_records/{resource}/{key}` (`403` when denied, `404` when outside `Query(ctx, user)`).

```go check="CanDelete"
CanDelete: func(record *models.Category) auth.Ability[models.User] {
	return policies.CanDeleteCategory(record)
},
```

### `Resource.Delete` and `409` conflict guards {#delete-handler}

When `Resource.Delete` is `nil`, Tinoleaf calls `model.Delete(ctx, record)` so model hooks and events run (answering `204 No Content`). Provide a custom `Delete` callback to check dependent records and return a descriptive `409` HTTP error:

{{go-snippet:category-delete}}

## Testing {#testing}

```go check="ActingAs,DeleteJSON,AssertForbidden,AssertNoContent"
client.ActingAs(viewerUser).DeleteJSON("/admin/_records/products/1").AssertForbidden()
client.ActingAs(adminUser).DeleteJSON("/admin/_records/products/3").AssertNoContent()
```

:::cards
- actions/bulk-delete-action | BulkDeleteAction | Multi-row transactional delete with per-record ability checks.
- resources/authorization | Authorization | All five mandatory `auth.Ability` fields on `Resource`.
:::
