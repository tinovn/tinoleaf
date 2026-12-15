---
title: Actions
navTitle: Overview
sectionTitle: Actions
description: Attach built-in actions (EditAction, DeleteAction, BulkDeleteAction) and custom actions (Action, HeaderAction, BulkCustomAction) with mandatory server-side authorization in Rust.
order: 60
---

Tinoleaf ships three built-in table actions (`EditAction`, `DeleteAction`, `BulkDeleteAction`) alongside typed custom actions (`Action`, `HeaderAction`, `BulkCustomAction`) for table rows, list/edit page headers, and bulk selection toolbars. Every action requires an explicit `can_run` closure (or resource policy method) and is re-verified on the server before any write occurs.

| Action | Registration | Placement | Policy checked |
| --- | --- | --- | --- |
| `EditAction` | `Table::action(EditAction)` | Each row | `Resource::can_update(user, record)` |
| `DeleteAction` | `Table::action(DeleteAction)` | Each row (with confirmation dialog) | `Resource::can_delete(user, record)` |
| `BulkDeleteAction` | `Table::bulk_action(BulkDeleteAction)` | Selected rows toolbar (with confirmation dialog) | `Resource::can_delete(user, record)` per record |
| `Action` | `Table::action(...)` / `Resource::header_actions()` | Row menu and/or edit page header | Mandatory `can_run(user, record)` |
| `HeaderAction` | `Table::header_action(...)` | List page header | Mandatory `can_run(user)` |
| `BulkCustomAction` | `Table::bulk_action(...)` | Selected rows toolbar | Mandatory `can_run(user, record)` per record |
| `CsvExport` | `Table::export_csv(...)` | List page header and bulk selection toolbar | `Resource::can_view_any` + mandatory `can_export(user)` |
| `CsvImport` | `Table::import_csv(...)` | List page header (CSV import dialog) | `Resource::can_create` + mandatory `can_import(user)` |

:::preview modal

## Action component library {#component-library}

:::gallery actions

## Per-row visibility and server re-verification {#per-row}

Every row returned by `GET {path}/_rows/{resource}` includes `_can: { view, update, delete, actions }`. When `can_update`, `can_delete`, or a custom row action's `can_run` returns `false`, the renderer hides that entry on the row, and `PATCH`, `DELETE`, and `POST {path}/_action/{resource}/{action}` re-check the exact same policy on the server (`403`) before input validation (`422`).

## Transactional bulk delete {#bulk-delete}

`POST {path}/_action/{resource}/bulk_delete` accepts `1` to `100` record keys (`ids`, deduplicated automatically):

1. **Scope gate (`404`):** Tinoleaf loads the batch through `R::query(user)`. If even one ID in `ids` is outside `query(user)` (or has an invalid key format), the entire batch returns `404` without deleting anything.
2. **Per-record `can_delete`:** records failing `can_delete(user, record)` are skipped rather than failing the batch; `ActionResult.notification` reports exact deleted vs skipped counts (`warning` tone when any were skipped, `success` when all were deleted).
3. **Database transaction:** all permitted `R::delete(record)` calls run inside a single transaction on the model's connection. If any delete fails partway (for example a `409` conflict or foreign-key constraint), the entire batch rolls back cleanly:

{{snippet:category-delete}}

:::preview toast

:::cards
- actions/custom-actions | Custom actions | Declare `Action`, `HeaderAction`, and `BulkCustomAction` with mandatory `can_run`.
- actions/modals-and-forms | Confirmation dialogs and modal forms | Confirm, type-name, required reason, and typed dialog input forms.
- actions/exports-and-imports | Exports and imports (CSV) | Configure `CsvExport` and `CsvImport` with UTF-8 BOM, formula safety, and transactional row errors.
- resources/authorization | Authorization | Configure `can_update`, `can_delete`, and `query(user)` scoping.
:::
