---
title: Inline cell editing
navTitle: Inline cell editing
groupTitle: Guides
description: Enable .Editable() on TextColumn, NumberColumn, MoneyColumn, and BadgeColumn in Go for single-cell Popover edits enforced by CanUpdate, DisabledWhen, UpdateInput, and inScope.
order: 51.5
---

The four most common list columns — `TextColumn`, `NumberColumn`, `MoneyColumn`, and `BadgeColumn` — support `.Editable()` so operators can update a single field directly from the table without leaving the list page. At rest, table rows stay clean as static text, formatted money, or `StatusBadge` pills; hovering or focusing a cell listed in `row._can.editable_columns` reveals a subtle dashed frame that opens a controlled `Popover` with explicit `Cancel` and `Save` actions (`Enter` to save, `Esc` to cancel).

`ToggleColumn` is editable too, without a dialog: see [ToggleColumn](tables/toggle-column).

:::showcase table-inline-edit

## Declaring `.Editable()` columns {#declaring}

Chain `.Editable()` on a column inside `Resource.Table`. At boot, Tinoleaf pairs the column with the same-named field in `Resource.Form` to inherit its input constraints (`Required`, `Min`, `Max`, `Step`, `MaxLength`, `Options`), `DisabledWhen` / `VisibleWhen` conditions, and `Update` validation rules:

{{go-snippet:product-inline-edit}}

For `BadgeColumn`, the `Popover` dropdown defaults to the static choices of the matching `Select` or `Radio` field in `Form`. Call `.EditableOptions(..)` to restrict inline transitions to a subset of those choices:

```go check="NewBadgeColumn,Label,Option,EditableOptions,Choice,ColorWarning,ColorInfo,ColorSuccess,ColorNeutral"
tinoleaf.NewBadgeColumn(&o.Status).
	Label("Status").
	Option("new", "Pending", schema.ColorWarning).
	Option("ship", "Shipping", schema.ColorInfo).
	Option("paid", "Paid", schema.ColorSuccess).
	Option("cancel", "Cancelled", schema.ColorNeutral).
	EditableOptions(
		schema.Choice{Value: "new", Label: "Pending"},
		schema.Choice{Value: "ship", Label: "Shipping"},
		schema.Choice{Value: "paid", Label: "Paid"},
	)
```

## Boot-time validation (`tinoleaf.New`) {#panel-check}

`tinoleaf.New` refuses to boot if an `.Editable()` column violates any safety invariant:

- The column is the model primary key, uses `tinoleaf.BelongsTo(..)` / `.Relationship(..)`, or defines `.URL(..)` / `.Download()`.
- The column is listed in `SensitiveFields` or has no matching non-statically-disabled field of a compatible kind in `Resource.Form`.
- A `BadgeColumn` targets a server-backed `Select` (`Relationship` / `OptionsUsing`), or `.EditableOptions(..)` is empty or contains a value outside the form field's static choices.
- `.Editable()` is used on a `TableWidget`, a custom `RelationManager` table, or a `CustomPage` `PageTable` (inherited relation tables automatically strip `editable`).

## Per-row authorization and `PATCH /_cell` {#security}

For every row in `_rows`, the server computes `row._can.editable_columns`, automatically omitting columns when the row is soft-deleted, `!CanUpdate`, or the matching form field is locked by `DisabledWhen` or hidden by `VisibleWhen` on that row's current state.

Submitting the `Popover` sends `PATCH {path}/_records/{resource}/{key}/_cell` with `{ "column": "<field>", "value": <scalar> }`. The handler enforces a strict security order:

1. Verify authentication (`401`), panel access, and `CanViewAny` (`403`).
2. Load the live (`deleted_at IS NULL`) record through `Resource.Query(ctx, user)` — out-of-scope or trashed records return `404`.
3. Check `CanUpdate` **before** parsing or validating the request body (`403` always beats `400` / `422`).
4. Verify `column` is allowlisted with `.Editable()` on `Resource.Table` and re-evaluate `DisabledWhen` and `VisibleWhen` against the stored record (`422` if locked or hidden).
5. Merge only the edited column into the held form state and validate via `UpdateInput.Rules` (`422 ValidationError` renders inline inside the open `Popover`, while many-to-many join rows and `Repeater` items remain untouched).
6. Run `Resource.Update` inside a database transaction and re-check `inScope`: if the new value moves the record out of `Query(ctx, user)`, the transaction **rolls back** and returns `403`.

## Testing {#testing}

```go check="ActingAs,PatchJSON,AssertStatus,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/products/1/_cell", map[string]any{"column": "price", "value": -5_000}).
	AssertStatus(422)

client.ActingAs(adminUser).
	PatchJSON("/admin/_records/products/1/_cell", map[string]any{"column": "price", "value": 415_000}).
	AssertOK()
```

:::cards
- tables/columns | Columns | Reference all seven typed Go table column constructors.
- forms/fields | Form fields | Lock or hide inline-editable cells per row with `DisabledWhen` and `VisibleWhen`.
:::
