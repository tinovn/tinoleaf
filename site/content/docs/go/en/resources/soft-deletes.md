---
title: Soft deletes & trash
navTitle: Soft deletes & trash
description: Enable the soft-delete lifecycle with SoftDelete (*time.Time) on a Go Resource, separate CanRestore / CanForceDelete abilities, and the ?trashed=with|only filter.
order: 34.5
---

Soft deletes keep removed rows in the table using a nullable timestamp field (`DeletedAt *time.Time`), hide them from default lists, relationship pickers, and table widgets, and let authorized users browse the trash, restore records, or delete them permanently.

## Declare SoftDelete on Resource {#declare}

Because `go.laravel.com/model` does not attach an implicit global `WHERE deleted_at IS NULL` scope, point `Resource.SoftDelete` at the model's `*time.Time` field so Tinoleaf emits `table.soft_deletes` and excludes trashed rows on every default read path:

```go check="Resource,SoftDelete,CanRestore,CanForceDelete,DeletedAt,Ability"
&tinoleaf.Resource[SoftProduct, User]{
	Slug:        "soft-products",
	Label:       "product",
	PluralLabel: "Products",
	SoftDelete:  func(p *SoftProduct) **time.Time { return &p.DeletedAt },
	CanRestore: func(*SoftProduct) auth.Ability[User] {
		return isAdmin
	},
	CanForceDelete: func(*SoftProduct) auth.Ability[User] {
		return isAdmin
	},
}
```

Leaving `SoftDelete` nil preserves hard deletes exactly as in `go/v0.1.0`. Leaving `CanRestore` or `CanForceDelete` nil **denies** the operation by default until you wire an explicit ability.

## Attach trash actions to the table {#table-actions}

Attach the four built-in methods on `*tinoleaf.Table`: `RestoreAction()`, `ForceDeleteAction()`, `BulkRestoreAction()`, and `BulkForceDeleteAction()`:

```go check="NewTable,NewTextColumn,EditAction,DeleteAction,RestoreAction,ForceDeleteAction,BulkDeleteAction,BulkRestoreAction,BulkForceDeleteAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Product")).
	EditAction().
	DeleteAction().
	RestoreAction().
	ForceDeleteAction().
	BulkDeleteAction().
	BulkRestoreAction().
	BulkForceDeleteAction()
```

> [!WARNING]
> Tinoleaf validates this at boot (`Register`): attaching any of the four trash actions when `Resource.SoftDelete` is `nil` (or returns `nil` or a pointer outside the model prototype) stops startup with an actionable error.

## Interface behavior & HTTP contract {#ui-http}

| Area | Behavior when `SoftDelete` is set |
| --- | --- |
| **Trash** filter | Added automatically to the filter bar with 3 modes: **Trash: default** (hide trashed), **With trashed** (`?trashed=with`), and **Only trashed** (`?trashed=only`) |
| `GET _rows/{slug}` | Filters `deleted_at IS NULL` by default; invalid `trashed` values or using `trashed=with\|only` without soft deletes returns `422` |
| `_options` & `TableWidget` | Always exclude soft-deleted rows so trashed records never appear in relationship pickers |
| Trashed rows (`_can.trashed`) | Display a **Trashed** badge, hide **Edit** and **Delete**, and expose **Restore** and **Delete permanently** gated by `_can.restore` and `_can.force_delete` |
| View & Edit pages (`page.trashed`) | Render a warning banner (`"This record is in the trash."`) at the top of the page with a **Restore** button when allowed. The Edit page can only be read: its fields are locked and it has no save button |
| Relations of a record in the trash | Read only. Adding, editing, deleting, sorting, attaching, or detaching a child answers `409` with a message to restore the parent first |
| `DELETE _records/{slug}/{key}` | Soft-deletes active records; returns `404` if the record is already trashed |
| `POST _action/{slug}/restore` & `bulk_restore` | Loads trashed records through `Query(ctx, user)`, checks `CanRestore` inside a transaction, and clears `DeletedAt` |
| `POST _action/{slug}/force_delete` & `bulk_force_delete` | Loads only trashed records (a live record returns `404`), checks `CanForceDelete`, requires typing the exact record name for single-row deletion, and removes rows permanently (`409 Conflict` on foreign-key restrictions, with nothing deleted) |
| Custom actions | Run only on live records: a trashed record returns `404`, and a trashed row has every `_can.actions` entry `false` |

With soft deletes on, Tinoleaf sets `DeletedAt` itself on **Delete**; the resource's `Delete` hook is called only by **Delete permanently**. `make:tinoleaf-resource --generate` on a model with a `DeletedAt *time.Time` field (column `deleted_at`) writes `SoftDelete`, the four trash actions and the `<Model>Restore` and `<Model>ForceDelete` policy abilities (both refusing, with a `TODO(tinoleaf)`).

## Database `UNIQUE` constraint note {#unique-index}

Standard database `UNIQUE` indexes (such as `products.sku`) still include trashed records. Because Laravel Go's `model.Unique` rule checks the whole table, creating a duplicate SKU returns a clean field-level `422` instead of a database `500`. If your domain must reuse unique values from trashed rows, use a partial unique index (`WHERE deleted_at IS NULL`) on PostgreSQL or adjust the value before soft-deleting.

:::cards
- actions/restore-action | RestoreAction | Restore individual or selected rows from the trash.
- actions/force-delete-action | ForceDeleteAction | Permanently delete records behind type-name confirmation and 409 handling.
- resources/authorization | Authorization | All seven resource abilities when soft deletes are enabled.
:::
