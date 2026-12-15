---
title: RestoreAction
navTitle: RestoreAction
groupTitle: Row actions
description: Restore soft-deleted records individually or in bulk on a Go table, hidden automatically on active rows or when CanRestore denies.
order: 60.25
---

`RestoreAction()` adds a **Restore** item to the row menu for soft-deleted rows (`_can.trashed == true`) permitted by `Resource.CanRestore`. Pair it with `BulkRestoreAction()` to restore 1–100 trashed rows inside one transaction via `POST {path}/_action/{resource}/restore` and `bulk_restore`.

:::showcase action-restore

## Usage {#usage}

```go check="NewTable,NewTextColumn,EditAction,DeleteAction,RestoreAction,BulkRestoreAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Product")).
	EditAction().
	DeleteAction().
	RestoreAction().
	BulkRestoreAction()
```

## Requirements & options {#options}

### Requires `Resource.SoftDelete` {#soft-delete}

Attaching `RestoreAction()` or `BulkRestoreAction()` requires setting `Resource.SoftDelete`. Leaving it `nil` stops boot during `Register` with a clear error:

```go check="SoftDelete,DeletedAt"
SoftDelete: func(p *SoftProduct) **time.Time { return &p.DeletedAt },
```

### Dedicated `Resource.CanRestore` ability {#can-restore}

When `CanRestore` is `nil`, restoring is denied by default. Once allowed, the renderer displays **Restore** in the row menu of trashed rows, **Restore selected** in the bulk selection bar, and the **Restore** button on the trashed View/Edit banner.

```go check="CanRestore,Ability"
CanRestore: func(*SoftProduct) auth.Ability[User] {
	return isAdmin
},
```

## HTTP contract {#http}

- `POST {path}/_action/{resource}/restore` with `{"key": "15"}`: checks `CanViewAny`, loads the trashed record through `Query(ctx, user)` (`404` if active or out of scope), checks `CanRestore` (`403` on denial), clears `DeletedAt` inside a transaction, and returns `ActionResult`.
- `POST {path}/_action/{resource}/bulk_restore` with `{"ids": ["15", "16"]}` (1–100 keys): evaluates `CanRestore` per row inside one transaction and reports restored and skipped counts.

:::cards
- actions/force-delete-action | ForceDeleteAction | Permanently delete trashed records behind type-name confirmation.
- resources/soft-deletes | Soft deletes & trash | Full guide to SoftDelete, the Trash filter, and UNIQUE constraints.
:::
