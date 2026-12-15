---
title: Validation
navTitle: Validation
groupTitle: Guides
description: Validate create and partial update payloads on the Go server with validation.For, validation.Sometimes, model.Unique.Ignore, and relationship scope checks.
order: 43
---

Validation rules live on the input structs passed to `tinoleaf.CreateWith` and `tinoleaf.UpdateWith`, ensuring every rule holds on the server regardless of the client.

## Create inputs and optional defaults {#create-input}

`CreateWith` decodes and validates the request body using your input struct's `Rules() validation.Rules` method (only after `CanCreate` allows the user):

{{go-snippet:product-input}}

Use `validation.Sometimes[T]` on fields like `Stock` and `IsVisible` so `in.IsVisible.Get()` distinguishes between an omitted field (apply your default) and an explicit `false` or `0`.

## Partial updates with `validation.Sometimes[T]` {#update-input}

On `PATCH {path}/_records/{resource}/{key}`, the renderer submits only changed fields. Wrap every field on your update struct in `validation.Sometimes[T]`, pass them directly into `model.Update(ctx, record, db.Values{...})`, and accept `*web.Request` in `Rules(r *web.Request)` to ignore the edited record's own key in `model.Unique`:

{{go-snippet:product-update-input}}

## Scoped relationship validation and `422` error display {#relationship-validation}

- **Scoped `belongs_to` check:** alongside `model.Exists[models.Category]()`, Tinoleaf verifies that any foreign key submitted for a `.Relationship(..)` field is reachable through the target resource's `CanViewAny` and `Query(ctx, user)`. Submitting an out-of-scope ID returns a `422` error on that field (`"Lựa chọn này không có trong danh sách."` in `tinoleaf.Vi`).
- **Field-level error messages:** failed validation returns `422 ValidationError`. The renderer displays per-field messages beneath each matching control and hides the generic English top-level summary.

:::cards
- resources/create-and-edit-pages | Create and edit pages | Wire validated input structs into `CreateWith` and `UpdateWith`.
- resources/scoping | Row scoping | See how post-write transaction checks prevent records from escaping `Query(ctx, user)`.
:::
