---
title: Optimistic locking & conflict warnings
navTitle: Optimistic locking
groupTitle: Guides
description: Prevent silent lost updates without adding database columns using Resource::CONFLICT_CHECK, row-locked FOR UPDATE transactions, and 409 comparison dialogs.
order: 44
---

When two operators edit the same record concurrently, the second save can silently overwrite changes committed moments earlier. Setting `CONFLICT_CHECK = true` on a `Resource` enables optimistic locking across edit forms, `has_many` relation modals, inline cell edits, and single-record actions without adding a `lock_version` column to your schema.

## Enabling `CONFLICT_CHECK` on a Resource {#enabling-conflict-check}

`Resource::CONFLICT_CHECK` defaults to `false` so existing JSON responses and write flows remain byte-for-byte unchanged unless opted in per resource:

```rust check="Resource,CONFLICT_CHECK,Form,TextInput,MoneyInput"
use tinoleaf::prelude::*;

impl Resource for ProductResource {
    type Model = Product;
    type Policy = ProductPolicy;
    type CreateInput = CreateProduct;
    type UpdateInput = UpdateProduct;

    const SLUG: &'static str = "products";
    const LABEL: &'static str = "Products";
    const CONFLICT_CHECK: bool = true;

    fn form() -> Form<Product> {
        Form::make()
            .field(TextInput::make(Product::name).label("Product name").required())
            .field(MoneyInput::make(Product::price).label("Price").vnd().required())
    }
}
```

The field name `_expected_version` is reserved by the optimistic locking protocol; declaring a form field with that name stops startup in `Panel::check`.

## Column-free `v1:<32-hex>` version tokens {#version-tokens}

When `CONFLICT_CHECK` is enabled, the server emits a `v1:<32 lowercase hex>` token in `Record.version` (`GET _records`), `InfolistRecord.version` (`GET _infolist`), and `Row._version` (`GET _rows` and editable `has_many` relation rows):

- **Independent of `updated_at` precision:** a domain-separated `HMAC-SHA256` (`tinoleaf:record-version:v1`) signs all canonicalized model attributes together with the sorted primary keys of every `MultiSelect::belongs_to_many` join table. Two writes within the same second on MySQL `DATETIME(0)`, `Repeater` JSON edits, and many-to-many pivot changes all produce a new version token immediately.
- **Soft compatibility for external API clients:** the Tinoleaf renderer automatically attaches `_expected_version` (`PATCH _records` and `has_many` updates) or `expected_version` (`PATCH _cell` and single-record `POST _action`) whenever a version token is present. External HTTP scripts that omit the version field continue to work as normal partial updates.

## Transactional locking and `409` redaction {#security-and-redaction}

- **Single `FOR UPDATE` transaction:** writes open a database transaction, lock the row via `SELECT ... FOR UPDATE` (on PostgreSQL and MySQL) scoped by `Resource::query(user)`, and verify `Policy::update` (or the action's `can_run` gate) **before** comparing version tokens in constant time. Unauthorized callers always receive `404` or `403`, never `409` or `422`.
- **Redacted `409 RecordConflictError` payloads:** `current_data` is included only when `Policy::view` allows viewing the record. Fields hidden by `visible_when` (evaluated against real unmasked server values), credential columns (`password`, `token`, `secret`, `api_key`), and related records outside `TargetResource::query(user)` are omitted or masked so the UI displays *"Outside view scope"* without leaking unrevealed values.

## Conflict resolution in the renderer {#renderer-resolution}

- **Edit pages and `RelationManager` dialogs:** your typed edits remain intact while a 3-column comparison dialog (*Field*, *Your value*, *Current server value*) highlights fields edited in both sessions versus fields changed only on the server. Operators can **Back to form**, **Load latest from server**, or **Keep and save my changes** (re-submitting only dirty fields against the new `current_version` so non-overlapping edits from colleagues are preserved).
- **Inline cell editing (`InlineEditPopover`) and `ActionDialog`:** the open popover or dialog stays in place, shows the updated server value or a refresh warning, and lets the operator press **Save** / confirm once more to proceed on `current_version`, or **Cancel** to refresh the table.

:::cards
- forms/validation | Validation | Pair partial `PATCH` payloads with `Sometimes<T>` so non-overlapping edits merge cleanly.
- resources/scoping | Row scoping | Learn how `Resource::query(user)` gates both read queries and locked write transactions.
- panels/boot-checks | Boot checks | Review every startup rule verified by `Panel::check`.
:::
