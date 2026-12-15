---
title: Create and edit pages
navTitle: Create and edit pages
description: Handle CreateWith and partial UpdateWith structs with validation.Sometimes, custom 409 Delete handlers, and session safety in Go.
order: 33
---

A resource's create page (`{path}/{slug}/create`) and edit page (`{path}/{slug}/{key}/edit`) render the `*tinoleaf.Form` returned by `Resource.Form`, while writes go through `tinoleaf.CreateWith`, `tinoleaf.UpdateWith`, and `Resource.Delete`. Leaving `Create` or `Update` `nil` disables that page cleanly.

## Typed create and partial update inputs {#inputs}

`tinoleaf.CreateWith` validates the JSON body into your input struct (calling its `Rules` method via Laravel Go's `validation.For`) before invoking your create function inside a database transaction:

{{go-snippet:product-input}}

On `PATCH {path}/_records/{slug}/{key}`, the renderer sends **only changed fields**. Wrap fields in `validation.Sometimes[T]` and pass them to `model.Update(ctx, p, db.Values{...})` so omitted fields keep their existing database values, using `model.Unique[models.Product]().Ignore(routeKey(r))` for unique fields:

{{go-snippet:product-update-input}}

## Persistence and custom `Delete` handlers {#persistence-hooks}

- **Default deletion:** when `Resource.Delete` is `nil`, Tinoleaf deletes the record with `model.Delete(ctx, record)` so ORM hooks and events run.
- **Custom deletion rules:** provide a `Delete` function to enforce domain constraints. In `go/examples/shop`, `Categories()` returns `web.Errorf(http.StatusConflict, ...)` (`409`) when products still belong to the category:

{{go-snippet:category-delete}}

## Edit page titles and browser safeguards {#edit-safeguards}

- **Edit page heading:** opening `{path}/{slug}/{key}/edit` requires both `CanViewAny` and `CanView(record)` and uses the first table column's value when it is a direct `TextColumn` of the model (falling back to `{Label} #{key}`).
- **Account-switch protection before writes:** before every `POST`, `PATCH`, or `DELETE`, the renderer calls `GET {path}/_me` and reloads without writing if another tab switched users.
- **Unsaved form preservation on `401`:** if a session expires while a form has unsaved edits, the renderer keeps the form state intact and prompts the user to sign in again in a new tab.
- **Relation managers below the edit page:** when a resource populates `Resource.Relations`, related-records tables render outside `</form>` on the edit page (never on create) so child modals never submit the parent form or lose unsaved input.

:::cards
- resources/relation-managers | Relation managers | Declare `NewHasMany` and `NewBelongsToMany` tables below the edit page.
- forms | Forms | Organize sections, `.Aside()` columns, and all eight Go field builders.
- forms/validation | Validation | Write `Rules()` methods with `validation.For`, `rule.*`, and `model.Unique`.
:::
