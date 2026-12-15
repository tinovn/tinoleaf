---
title: Validation
navTitle: Validation
groupTitle: Guides
description: Validate create and partial update payloads on the Rust server with #[laravel::input], Sometimes<T>, unique route ignores, and relationship scope checks.
order: 43
---

Validation rules live on `Resource::CreateInput` and `Resource::UpdateInput`, never solely on UI field builders, so every rule holds regardless of how a client calls the HTTP endpoints.

## Create inputs and database defaults {#create-input}

`make:tinoleaf-resource --generate` scaffolds `CreateInput` with `#[laravel::input(fills = Model)]` and `#[validate(authenticated)]` (policy authorization runs before `request.validate`, so unauthorized users receive `403` before validation runs):

{{snippet:product-input}}

Fields that have a database default (such as `stock` or `is_visible`) use `Sometimes<T>` even on `CreateInput`: when the create form omits an untouched optional field, the database default applies automatically.

## Partial updates with `Sometimes<T>` and `ignore = route("key")` {#update-input}

On `PATCH {path}/_records/{resource}/{key}`, the renderer submits only the fields that changed. Wrapping every field of `UpdateInput` in `laravel::validation::Sometimes<T>` preserves unchanged columns, and `ignore = route("key")` excludes the record currently being edited from `unique(..)` checks:

{{snippet:product-update-input}}

## Scoped relationship validation and `422` error display {#relationship-validation}

- **Scoped `belongs_to` check:** `#[validate(exists(Category::id))]` checks that the ID exists in the table, and Tinoleaf additionally verifies that the chosen ID is reachable through the related resource's `can_view_any(user)` and `query(user)`. Choosing an out-of-scope ID returns a `422` error on that field (`"Lựa chọn này không có trong danh sách."` in `Locale::Vi`).
- **Field-level error messages:** when validation fails, the server returns `422 ValidationError` (`{ "message": "...", "errors": { "sku": ["..."] } }`). The renderer attaches each message to its matching form control and suppresses the framework's generic English top-level summary.

:::cards
- resources/create-and-edit-pages | Create and edit pages | Wire validated inputs into `Resource::create` and `Resource::update`.
- resources/scoping | Row scoping | See how post-write transaction checks prevent records from leaving `query(user)`.
:::
