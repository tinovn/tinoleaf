---
title: Authorization
navTitle: Authorization
description: Enforce all five required auth.Ability policies on every Go Resource, check permissions before input validation, and control per-row actions.
order: 34
---

Every `tinoleaf.Resource[M, U]` requires five non-nil `auth.Ability[U]` policy fields. Leaving any of them `nil` stops `laravel.New` at startup with a fix-it message, and `make:tinoleaf-resource` scaffolds policies where all five return `auth.Allow(false)`.

## The five resource abilities {#five-permissions}

{{go-snippet:product-access}}

| Field | Type | What it guards |
| --- | --- | --- |
| `CanViewAny` | `auth.Ability[U]` | Sidebar menu entry, list page `_schema`, `GET _rows/{slug}`, `TableWidget`, relationship cell titles, and `_options` |
| `CanView` | `func(*M) auth.Ability[U]` | Opening one record: edit page `_schema?page={slug}/{key}/edit` and `GET _records/{slug}/{key}` (requires `CanViewAny` first) |
| `CanCreate` | `auth.Ability[U]` | Create button, `_schema?page={slug}/create`, `_options` for create fields, and `POST _records/{slug}` |
| `CanUpdate` | `func(*M) auth.Ability[U]` | Row `EditAction` button, `_options` with `?record={key}`, and `PATCH _records/{slug}/{key}` |
| `CanDelete` | `func(*M) auth.Ability[U]` | Row `DeleteAction` button, `DELETE _records/{slug}/{key}`, and per-record eligibility in `POST _action/{slug}/bulk_delete` |

> [!WARNING]
> `CanView` only guards opening an individual record by key; it does **not** remove rows from `GET _rows/{slug}`, table widgets, or relationship option lists. To hide records from lists, filter them out in `Resource.Query(ctx, user)`.

## Two additional abilities for soft deletes {#soft-delete-permissions}

When a resource configures `SoftDelete`, authorization expands to **seven abilities**. Both additional fields are optional and **deny by default** when left `nil` so existing resources remain untouched:

| Field | Type | What it guards |
| --- | --- | --- |
| `CanRestore` | `func(*M) auth.Ability[U]` | Row `RestoreAction`, the **Restore** button on trashed View/Edit banners, and `POST _action/{slug}/restore` / `bulk_restore` (`nil` = deny) |
| `CanForceDelete` | `func(*M) auth.Ability[U]` | Row `ForceDeleteAction` and `POST _action/{slug}/force_delete` / `bulk_force_delete` (`nil` = deny) |

## Authorization always runs before validation {#before-validation}

On every write endpoint (`POST`, `PATCH`, `DELETE`, and `bulk_delete`), Tinoleaf checks panel access, loads the record through `Query(ctx, user)` (`404` if absent), and evaluates the `auth.Ability[U]` function **before** validating input `Rules`.

Unauthorized users always receive `403`—never `422`—so they cannot use `model.Unique` or `model.Exists` validation errors to probe database state.

## Page `can` vs per-row `_can` {#page-vs-row-can}

- In `_schema` for a list page, `page.can.create` reflects `CanCreate` (and `Create != nil`), while `page.can.update` and `page.can.delete` indicate whether the table enables `EditAction`, `DeleteAction`, or `BulkDeleteAction`.
- In `_rows`, each row carries its own `_can: { view, update, delete }` (plus `restore`, `force_delete`, and `trashed` when `true` on resources with `SoftDelete`) evaluated for that specific record pointer, hiding disallowed buttons in the UI while the server re-checks the ability on every write.

:::cards
- resources/soft-deletes | Soft deletes & trash | Configure `SoftDelete`, `CanRestore`, and `CanForceDelete`.
- resources/scoping | Row scoping | Filter which rows a user can see or write with `Query(ctx, user)`.
- access | Users and access | Combine `Panel.Access`, `LoginGuard`, and `auth.Ability` policies.
:::
