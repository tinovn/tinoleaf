---
title: Create and edit pages
navTitle: Create and edit pages
description: Handle typed CreateInput and partial UpdateInput structs, model persistence hooks, custom 409 delete rules, and session safety in Rust.
order: 33
---

A resource's create page (`{path}/{slug}/create`) and edit page (`{path}/{slug}/{key}/edit`) render the `Form<Self::Model>` returned by `Resource::form`, while all writes go through typed input structs and async persistence methods on `Resource`.

## Typed create and partial update inputs {#inputs}

Tinoleaf separates create and update payloads into two associated types (`CreateInput` and `UpdateInput`) derived with `#[laravel::input(fills = Model)]`:

{{snippet:product-input}}

For `PATCH {path}/_records/{slug}/{key}`, the renderer sends **only the fields the user edited**. Wrapping fields in `laravel::validation::Sometimes<T>` leaves omitted columns untouched in the database, and `unique(Product::sku, ignore = route("key"))` allows keeping the record's own SKU:

{{snippet:product-update-input}}

## Persistence hooks (`create`, `update`, `delete`) {#persistence-hooks}

Writes always execute through your `Resource::create`, `Resource::update`, and `Resource::delete` methods inside a database transaction on the model's connection:

- Using `create!(Model { ..input })`, `update!(record { ..input })`, and `record.delete()` ensures your ORM model hooks, events, and `created_at` / `updated_at` timestamps run normally.
- You can enforce domain invariants before writing or deleting. For example, `CategoryResource::delete` in `examples/shop` aborts with HTTP `409` and a clear Vietnamese explanation when products still belong to that category:

{{snippet:category-delete}}

## Writing through another service (`TRANSACTIONAL`) {#no-transaction}

When the write functions send data to another service over HTTP, the default transaction holds a database connection for as long as they wait for the network. Set `TRANSACTIONAL` to `false` and Tinoleaf opens no transaction around `create`, `update`, `delete`, inline cell edits, custom actions, and trash actions, including when the resource is the child of a `has_many` relation manager:

```rust check="TRANSACTIONAL,Resource"
impl Resource for InvoiceResource {
    const TRANSACTIONAL: bool = false;
    // ...
}
```

Permissions, the `query(user)` scope, the record version, and the input are still checked in the same order.

> [!WARNING]
> Without a transaction, **your write function takes care of half-finished work**: Tinoleaf undoes nothing when a write stops half-way.

- **Repeated or partial writes:** use an idempotency key or a reconciliation step in the receiving service. A function that also writes to the app's own database opens its own transaction for that part.
- **A record that leaves the scope:** a record no longer in `query(user)` after the write still answers `403`, and the change stays.
- **Actions on several rows:** when one row fails, the rows done before it keep their result.
- **`CONFLICT_CHECK`:** versions are still compared, but the row is not locked. Two people saving at the same moment can both pass, so the receiving service makes the last check.
- **What Tinoleaf still writes to the database itself:** `soft_delete_column`, the order column of `.reorderable(..)`, the join table of `belongs_to_many`, and the foreign key of a `has_many` child.
- **CSV import:** `import_csv(..)` needs the transaction to keep every row or none, so `Panel::check` refuses it together with `TRANSACTIONAL = false`.

## Save and add another (`CREATE_ANOTHER`) {#save-and-add-another}

Set `const CREATE_ANOTHER: bool = true;` on a `Resource` to add a secondary **Save and add another** action on `{path}/{slug}/create` whenever `can_create(user)` holds (never emitted on `edit` or custom pages). Mark shared classification fields with `.keep_on_create_another()` (supported on all 14 non-upload fields; rejected at compile time / `Panel::check` on `FileUpload` and sensitive credential fields):

```rust check="CREATE_ANOTHER,Select,make,relationship,keep_on_create_another"
const CREATE_ANOTHER: bool = true;

let category = Select::make(Product::category_id)
    .relationship(Category::name)
    .keep_on_create_another();
```

After a `201` response, the renderer stays on the create screen, resets non-kept fields to their defaults, re-evaluates `visible_when` / `disabled_when`, updates the clean baseline so navigating away immediately does not prompt, focuses the first field, and announces a status link to the newly created record.

## Edit page titles and browser safeguards {#edit-safeguards}

- **Edit page heading:** when opening `{path}/{slug}/{key}/edit` (which checks both `can_view_any` and `can_view`), Tinoleaf uses the first table column's value as the page title if it is a direct `TextColumn` of the model, falling back to `{label} #{key}`.
- **Account-switch protection before writes:** before every `POST`, `PATCH`, or `DELETE`, the renderer calls `GET {path}/_me`. If another browser tab signed out and signed in as a different user, saving is blocked and requires a page reload instead of submitting under the new user's session.
- **Unsaved form preservation on `401`:** if a session expires while a form has unsaved edits or pending uploads, the renderer keeps the form values on screen, shows a warning banner with a link to sign in from a new tab, and on window focus verifies `GET {path}/_me` (plus active `ContextPicker` state when configured) and refreshes CSRF so the user can press Save immediately.
- **Relation managers below the edit page:** when a resource declares `Resource::relations()`, related-records tables render outside `</form>` on the edit page (never on create) so modal create, edit, or attach never submits the parent form or clears unsaved edits.

:::cards
- resources/relation-managers | Relation managers | Manage `has_many` and `belongs_to_many` records below the edit page.
- forms | Forms | Organize sections, `.aside()` columns, and all eight field types.
- forms/validation | Validation | Write server-side rules and relationship checks on input structs.
:::
