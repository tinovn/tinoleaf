---
title: Actions
navTitle: Overview
sectionTitle: Actions
description: Attach built-in actions (EditAction, DeleteAction, BulkDeleteAction) and custom actions (NewAction, NewHeaderAction, NewBulkAction) with mandatory server-side abilities in Go.
order: 60
---

Tinoleaf ships three built-in table actions (`.EditAction()`, `.DeleteAction()`, `.BulkDeleteAction()`) alongside typed custom actions (`NewAction`, `NewHeaderAction`, `NewBulkAction`, and their `WithInput` counterparts) for table rows, list/edit page headers, and bulk selection toolbars. Every custom action must declare a `CanRun` `auth.Ability` and is re-verified on the server before any write runs.

| Registration | Placement | Ability checked |
| --- | --- | --- |
| `Table.EditAction()` | Each row | `Resource.CanUpdate(record)` |
| `Table.DeleteAction()` | Each row (with confirmation dialog) | `Resource.CanDelete(record)` |
| `Table.BulkDeleteAction()` | Selected rows toolbar (with confirmation dialog) | `Resource.CanDelete(record)` per record |
| `Table.Action(...)` / `Resource.HeaderActions` | Row menu and/or edit page header | Mandatory `CanRun(record)` |
| `Table.HeaderAction(...)` | List page header | Mandatory `CanRun(ability)` |
| `Table.BulkAction(...)` | Selected rows toolbar | Mandatory `CanRun(record)` per record |
| `Table.ExportCSV(...)` | List page header and bulk selection toolbar | `Resource.CanViewAny` + mandatory `CanExport(ability)` |
| `Table.ImportCSV(...)` | List page header (CSV import dialog) | `Resource.CanCreate` + mandatory `CanImport(ability)` |

:::preview modal

## Action component library {#component-library}

:::gallery actions

## Per-row visibility and server re-verification {#per-row}

Every row returned by `GET {path}/_rows/{resource}` includes `_can: { view, update, delete, actions }`. When `CanUpdate`, `CanDelete`, or a custom row action's `CanRun` denies a row, the renderer omits that entry on the row, and `PATCH`, `DELETE`, and `POST {path}/_action/{resource}/{action}` re-run the exact same ability on the server (`403`) before input validation (`422`).

## Transactional bulk delete {#bulk-delete}

`POST {path}/_action/{resource}/bulk_delete` accepts `1` to `100` record keys (`ids`, deduplicated automatically):

1. **Scope gate (`404`):** Tinoleaf loads the batch through `Resource.Query(ctx, user)`. If even one ID in `ids` is outside `Query` (or has a non-canonical key format), the entire batch returns `404` without deleting anything.
2. **Per-record `CanDelete`:** records denied by `CanDelete(record)` are skipped; `ActionResult.notification` reports exact deleted vs skipped counts (`warning` tone when any were skipped, `success` when all were deleted).
3. **Database transaction:** all permitted deletes (`Resource.Delete` or `model.Delete`) run inside a single transaction. Any error partway (such as a `409` conflict or foreign-key violation) rolls back the entire batch:

{{go-snippet:category-delete}}

:::preview toast

:::cards
- actions/custom-actions | Custom actions | Declare `NewAction`, `NewHeaderAction`, and `NewBulkAction` with mandatory `CanRun`.
- actions/modals-and-forms | Confirmation dialogs and modal forms | Confirm, type-name, required reason, and typed `WithInput` dialog forms.
- actions/exports-and-imports | Exports and imports (CSV) | Configure `NewCSVExport` and `NewCSVImport` with UTF-8 BOM, formula safety, and transactional row errors.
- resources/authorization | Authorization | Configure `CanUpdate`, `CanDelete`, and `Query` scoping.
:::
