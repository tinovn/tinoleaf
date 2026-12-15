---
title: ForceDeleteAction
navTitle: ForceDeleteAction
groupTitle: Row actions
description: Permanently delete soft-deleted records on a Go table behind type-name confirmation, dedicated CanForceDelete checks, and 409 foreign-key handling.
order: 60.26
---

`ForceDeleteAction()` adds a danger **Delete permanently** item to the row menu of trashed rows (`_can.trashed == true`) when `Resource.CanForceDelete` allows it. Single-row deletion always requires typing the exact record name in `ConfirmDialog kind="type-name"` before posting to `POST {path}/_action/{resource}/force_delete`.

:::showcase action-force-delete

## Usage {#usage}

```go check="NewTable,NewTextColumn,DeleteAction,RestoreAction,ForceDeleteAction,BulkForceDeleteAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Product")).
	DeleteAction().
	RestoreAction().
	ForceDeleteAction().
	BulkForceDeleteAction()
```

## Requirements & options {#options}

### Requires `Resource.SoftDelete` {#soft-delete}

Attaching `ForceDeleteAction()` or `BulkForceDeleteAction()` without setting `Resource.SoftDelete` fails boot during `Register`:

```go check="SoftDelete,DeletedAt"
SoftDelete: func(p *SoftProduct) **time.Time { return &p.DeletedAt },
```

### Dedicated `Resource.CanForceDelete` ability {#can-force-delete}

`CanForceDelete` is independent of `CanDelete` and defaults to `nil` (deny), letting staff move items into the trash while restricting permanent erasure to senior administrators:

```go check="CanForceDelete,Ability"
CanForceDelete: func(*SoftProduct) auth.Ability[User] {
	return isAdmin
},
```

### Safe confirmation & `409 Conflict` handling {#confirm-409}

- **Single record:** opens a `type-name` confirmation dialog (`closeOnBackdrop={false}`) that unlocks **Delete permanently** only after the exact record name is typed.
- **Bulk (`BulkForceDeleteAction()`):** always opens a danger confirmation dialog before calling `POST {path}/_action/{resource}/bulk_force_delete` with 1–100 keys.
- **Trashed records only:** the server loads only records with `deleted_at` set; a live record returns `404` (the whole batch for bulk), so a record must go to the trash before it can be deleted permanently.
- **Foreign-key restriction (`409 Conflict`):** if related records block permanent removal (`RESTRICT`), the transaction rolls back and returns `409`; the renderer displays the conflict detail in an error toast.

:::cards
- actions/restore-action | RestoreAction | Restore soft-deleted records from the trash.
- resources/soft-deletes | Soft deletes & trash | Configure SoftDelete, the Trash filter, and boot checks.
:::
