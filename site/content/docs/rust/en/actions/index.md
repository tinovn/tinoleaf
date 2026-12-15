---
title: Actions
navTitle: Overview
sectionTitle: Actions
description: Attach server-verified EditAction, DeleteAction, and transactional BulkDeleteAction buttons to Rust resource tables.
order: 60
---

Version `0.1.0` ships three built-in table actions—`EditAction`, `DeleteAction`, and `BulkDeleteAction`—each gated per record by your resource's policy methods and verified again on the server before any write occurs.

| Action | Registration on `Table` | Placement | Policy checked |
| --- | --- | --- | --- |
| `EditAction` | `.action(EditAction)` | Each row | `Resource::can_update(user, record)` |
| `DeleteAction` | `.action(DeleteAction)` | Each row (with confirmation dialog) | `Resource::can_delete(user, record)` |
| `BulkDeleteAction` | `.bulk_action(BulkDeleteAction)` | Selected rows toolbar (with confirmation dialog) | `Resource::can_delete(user, record)` per record |

:::preview modal

## Action component library {#component-library}

:::gallery actions

## Per-row visibility and server re-verification {#per-row}

Every row returned by `GET {path}/_rows/{resource}` includes `_can: { view, update, delete }`. When `can_update` or `can_delete` returns `false` for a row, the renderer hides that button on the row, and `PATCH` / `DELETE` endpoints enforce the exact same check on the server (`403`).

## Transactional bulk delete {#bulk-delete}

`POST {path}/_action/{resource}/bulk_delete` accepts `1` to `100` record keys (`ids`, deduplicated automatically):

1. **Scope gate (`404`):** Tinoleaf loads the batch through `R::query(user)`. If even one ID in `ids` is outside `query(user)` (or has an invalid key format), the entire batch returns `404` without deleting anything.
2. **Per-record `can_delete`:** records failing `can_delete(user, record)` are skipped rather than failing the batch; the `ActionResult.notification` reports exact deleted vs skipped counts (`warning` tone when any were skipped, `success` when all were deleted).
3. **Database transaction:** all permitted `R::delete(record)` calls run inside a single transaction on the model's connection. If any delete fails partway (for example a `409` conflict or foreign-key constraint), the entire batch rolls back cleanly:

{{snippet:category-delete}}

:::preview toast

> [!NOTE]
> Custom user-defined actions (with and without modal forms) are planned on the roadmap outside `0.1.0`.

:::cards
- resources/authorization | Authorization | Configure `can_update` and `can_delete` per record.
- project/roadmap | Roadmap | See planned custom actions and export capabilities.
:::
