---
title: Authorization
navTitle: Authorization
description: Enforce all five required policy methods on every Rust Resource, verify authorization before input validation, and control per-row actions.
order: 34
---

Every `Resource` in Tinoleaf must implement five explicit authorization methods. None of them has a default trait implementation, so forgetting a permission is a compile error, and `make:tinoleaf-resource` scaffolds policies where all five return `false`.

## The five resource permissions {#five-permissions}

{{snippet:product-access}}

| Method | Signature | What it guards |
| --- | --- | --- |
| `can_view_any` | `fn(&User) -> bool` | Sidebar menu visibility, list page `_schema`, `GET _rows/{slug}`, `TableWidget`, relationship cell titles, and `_options` |
| `can_view` | `fn(&User, &Model) -> bool` | Opening one record: edit page `_schema?page={slug}/{key}/edit` and `GET _records/{slug}/{key}` (requires `can_view_any` first) |
| `can_create` | `fn(&User) -> bool` | Create button, `_schema?page={slug}/create`, `_options` for create fields, and `POST _records/{slug}` |
| `can_update` | `fn(&User, &Model) -> bool` | Row `EditAction` button, `_options` with `?record={key}`, and `PATCH _records/{slug}/{key}` |
| `can_delete` | `fn(&User, &Model) -> bool` | Row `DeleteAction` button, `DELETE _records/{slug}/{key}`, and per-record eligibility inside `POST _action/{slug}/bulk_delete` |

> [!WARNING]
> `can_view` guards opening an individual record by key; it does **not** filter rows out of `GET _rows/{slug}`, table widgets, or relationship option lists. To hide records from lists, filter them out in `Resource::query(user)`.

## Two additional permissions for soft deletes {#soft-delete-permissions}

When a resource declares `soft_delete_column()`, authorization expands to **seven permissions**. Both additional methods default to `false` (deny by default) so existing resources require no changes:

| Method | Signature | What it guards |
| --- | --- | --- |
| `can_restore` | `fn(&User, &Model) -> bool` | Row `RestoreAction`, the **Restore** button on trashed View/Edit banners, and `POST _action/{slug}/restore` / `bulk_restore` (default `false`) |
| `can_force_delete` | `fn(&User, &Model) -> bool` | Row `ForceDeleteAction` and `POST _action/{slug}/force_delete` / `bulk_force_delete` (default `false`) |

## Authorization always runs before validation {#before-validation}

On every write endpoint (`POST`, `PATCH`, `DELETE`, and `bulk_delete`), Tinoleaf checks panel access, loads the record through `query(user)` (`404` if absent), and checks the resource/record policy **before** calling `request.validate::<Input>()`.

An unauthorized user always receives `403`—never `422`—so they cannot probe validation rules such as `unique(Product::sku)` or `exists(Category::id)` to discover database contents.

## Page `can` vs per-row `_can` {#page-vs-row-can}

- In `_schema` for a list page, `page.can.create` reflects `can_create(user)`, while `page.can.update` and `page.can.delete` indicate whether the table declares `EditAction` / `DeleteAction` (or `BulkDeleteAction`).
- In `_rows`, each row carries its own `_can: { view, update, delete }` (plus `restore`, `force_delete`, and `trashed` when `true` on soft-delete resources) evaluated against that specific model instance, hiding row buttons the user may not use while the server re-verifies the policy on any write request.

:::cards
- resources/soft-deletes | Soft deletes & trash | Configure `soft_delete_column`, `can_restore`, and `can_force_delete`.
- resources/scoping | Row scoping | Filter which rows a user can see or write with `query(user)`.
- access | Users and access | Combine `Panel::access`, `login_guard`, and resource policies.
:::
