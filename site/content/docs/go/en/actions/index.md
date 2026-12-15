---
title: Actions
navTitle: Overview
sectionTitle: Actions
description: Attach server-verified EditAction, DeleteAction, and transactional BulkDeleteAction buttons to Go resource tables.
order: 60
---

Version `go/v0.1.0` ships three built-in table actions—`.EditAction()`, `.DeleteAction()`, and `.BulkDeleteAction()`—each gated per record by your resource's `auth.Ability` policies and verified again on the server before any write occurs.

| Method on `*Table` | Placement | Ability checked |
| --- | --- | --- |
| `.EditAction()` | Each row | `Resource.CanUpdate(record)` |
| `.DeleteAction()` | Each row (with confirmation dialog) | `Resource.CanDelete(record)` |
| `.BulkDeleteAction()` | Selected rows toolbar (with confirmation dialog) | `Resource.CanDelete(record)` per record |

:::preview modal

## Action component library {#component-library}

:::gallery actions

## Per-row visibility and server re-verification {#per-row}

Every row returned by `GET {path}/_rows/{resource}` includes `_can: { view, update, delete }`. When `CanUpdate` or `CanDelete` denies a row, the renderer omits that button on the row, and `PATCH` / `DELETE` endpoints re-run the exact same ability on the server (`403`).

## Transactional bulk delete {#bulk-delete}

`POST {path}/_action/{resource}/bulk_delete` accepts `1` to `100` record keys (`ids`, deduplicated automatically):

1. **Scope gate (`404`):** Tinoleaf loads the batch through `Resource.Query(ctx, user)`. If even one ID in `ids` is outside `Query` (or has a non-canonical key format), the entire batch returns `404` without deleting anything.
2. **Per-record `CanDelete`:** records denied by `CanDelete(record)` are skipped; `ActionResult.notification` reports exact deleted vs skipped counts (`warning` tone when any were skipped, `success` when all were deleted).
3. **Database transaction:** all permitted deletes (`Resource.Delete` or `model.Delete`) run inside a single transaction. Any error partway (such as a `409` conflict or foreign-key violation) rolls back the entire batch:

{{go-snippet:category-delete}}

:::preview toast

> [!NOTE]
> Custom user-defined actions (with and without modal forms) are planned on the roadmap outside `go/v0.1.0`.

:::cards
- resources/authorization | Authorization | Configure `CanUpdate` and `CanDelete` abilities per record.
- project/roadmap | Roadmap | See planned custom actions and export capabilities.
:::
