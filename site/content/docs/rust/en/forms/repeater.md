---
title: Repeater
navTitle: Repeater
groupTitle: Fields
description: Repeatable structured list builder Repeater in Rust with up to 2 nesting levels, server-owned item_key and lock_field protection, conditional sub-fields, and drag-and-drop ordering.
order: 40.88
---

`Repeater` edits a repeatable list of structured objects stored in a JSON column (`serde_json::Value`, `laravel::db::Json<T>`, or their `Option<...>` variants; plain `String` columns are rejected at compile time). It works on resource forms and `RelationManager` forms (not action dialogs), supports up to two nesting levels, and enforces all shape, key, and lock rules on the server.

## Two-level form example {#form-example}

The Shop demo configures product option groups with a nested `values` repeater, server-owned `code` and `locked` keys, conditional `disabled_when` on locked items, and `visible_when` toggling between swatch notes and value lists:

{{snippet:product-option-groups}}

## Assigning `item_key` on create and update {#assigning-item-key}

Tinoleaf does not generate keys for new items: on create all submitted keys are stripped, and on update any item whose key does not match an existing stored item at the same level and parent has its key stripped so it becomes a new item. Assign stable keys (such as `g_1`, `v_1`) in `Resource::create` and `Resource::update`:

{{snippet:product-option-group-codes}}

## Builder methods {#builder-methods}

| Method | Default | Purpose |
| --- | --- | --- |
| `Repeater::make(col)` | — | Top-level repeater bound to a `RepeaterValue` JSON column |
| `Repeater::make_untyped("name")` | — | Nested repeater (level 2) inside a parent `Repeater` |
| `.field(..)` | Required (`1..=30`) | Appends an untyped sub-field (`TextInput::make_untyped(..)`, `Select::make_untyped(..)`, `Repeater::make_untyped(..)`, …) |
| `.add_label("...")` | Locale default | Label of the button that adds a new item |
| `.item_key("code")` | None | Server-owned string key matching existing items on update |
| `.item_label("name")` | None | Sub-field shown as the card heading (must be a non-repeater sub-field) |
| `.lock_field("locked")` | None | Server-owned boolean flag marking items that cannot be deleted; needs `item_key` |
| `.reorderable(bool)` | `true` | Enables drag-and-drop and move-up/move-down buttons (omitted from schema when `false`) |
| `.collapsible(bool)` | `false` | Allows items to collapse and expand |
| `.cloneable(bool)` | `false` | Adds a duplicate button (clones are created unlocked and without `item_key`) |
| `.min_items(u16)` | None (`0..=200`) | Minimum number of items required on save |
| `.max_items(u16)` | `200` (`1..=200`) | Maximum number of items allowed on save |
| `.columns(u8)` | `1` (`1..=4`) | Sub-field grid columns inside each item |
| `.default([..])` | None | Initial list of `RepeaterItem` maps on the create form |

Shared options `.label(..)`, `.required()`, `.disabled()`, `.disabled_when(..)`, `.visible_when(..)`, `.hint(..)`, `.column_span(..)`, and `.column_span_full()` are supported (`placeholder` is omitted).

Inside a `Repeater`, sub-field conditions use untyped helpers (`When::eq_untyped`, `When::neq_untyped`, `When::is_in_untyped`, `When::not_in_untyped`, `When::filled_untyped`, `When::blank_untyped`) and may target sibling sub-fields as well as the repeater's own `item_key` (string) and `lock_field` (boolean).

## Dependent choices inside repeater items {#dependent-options}

Untyped `Select::make_untyped(..)` and `MultiSelect::make_untyped(..)` sub-fields inside a `Repeater` (both nesting levels, on a resource form) support `.options_using(..)` and `.depends_on(..)`. The renderer posts to `POST {path}/_options/{resource}/{field_path}` using the dotted path **without item indexes** (for example `option_groups.show_if_value`), sending `form`, the current `item`, and `item_index` (such as `[1]` or `[1, 0]`).

In the Shop demo, each option group can be made conditional on a choice from any preceding group:

{{snippet:product-dependent-options}}

On save, the server re-runs each visible, unlocked `options_using` sub-field callback against the normalized `form`, `item`, and `item_index` (with empty `q`), returning `422` at the full dotted path such as `option_groups.1.show_if_value` if a submitted choice is no longer allowed. `Repeater` fields inside `RelationManager` forms cannot use `options_using`.

## Boot checks and server validation {#server-rules}

`Panel::check` refuses to boot when a repeater is placed in an action dialog, nested deeper than 2 levels, declares 0 or more than 30 sub-fields, mixes forbidden sub-fields (`FileUpload`, `JsonInput`, relationship `Select`, relationship `MultiSelect`, or `options_using` inside a `RelationManager` form), collides a sub-field name with `item_key` or `lock_field`, points `item_label` at a missing or nested repeater field, sets `min_items > max_items`, points `depends_on` outside the item scope or at itself, or gives a sub-field a `column_span` wider than the repeater's `columns`.

On `POST` and `PATCH`, the server validates recursively before `CreateInput` / `UpdateInput` runs and returns `422` errors keyed by dotted paths (such as `option_groups.1.values.0.label`):

1. **Shape and types:** values must be arrays of objects or `null` (`null` normalizes to `[]`); unknown keys are stripped; every sub-field type is checked strictly.
2. **Bounds:** enforces `min_items`, `max_items` (capped at `200`), and `required` (at least 1 item).
3. **Keys and server-owned locks:** duplicate `item_key` returns `422` at `<field>.<i>`; client-sent `lock_field` values are always ignored (existing items keep their stored flag, new items become `false`).
4. **Locked-item protection:** removing a locked item, removing a parent that contains a locked child, hiding a nested repeater with a locked child, or moving a locked child to another parent returns `422` at the repeater key.
5. **Conditional sub-fields:** `visible_when` evaluates in dependency order (hidden sub-fields evaluate as `null` and are dropped from the saved item), then `disabled_when` preserves the stored value on existing items or uses `default` on new items.
6. **Dependent choices (`options_using`):** re-validates every visible, unlocked, non-empty `options_using` sub-field against the normalized form and item (`422` at the sub-field's dotted path on mismatch).

## Displaying a `Repeater` on view pages {#view-pages}

Tinoleaf does not add a separate infolist entry type for repeaters. To inspect stored repeater JSON on a read-only view page, use `JsonEntry::make(Product::option_groups)`:

```rust check="JsonEntry,make,label,placeholder,column_span_full"
JsonEntry::make(Product::option_groups)
    .label("Option groups")
    .placeholder("No option groups")
    .column_span_full()
```

:::cards
- forms/fields | Fields | Review all fifteen field builders, `visible_when`, and `When::*_untyped`.
- forms/json-input | JsonInput & JsonEntry | Display structured JSON values read-only on infolist view pages.
:::
