---
title: Select
navTitle: Select
groupTitle: Fields
description: Static dropdown, server-computed dependent options (options_using), or remote belongs_to Combobox in Rust, enforcing permissions and row scope on the server.
order: 40.3
---

`Select` operates in three modes: with static `.options(..)`, the renderer draws a `SelectInput` dropdown; with `.relationship(Target::title)`, the renderer draws a searchable `Combobox` backed by `GET {path}/_options/{resource}/{field}` (up to 50 choices scoped through `TargetResource::query(user)` and `can_view_any`); with `.options_using(..)`, the server computes dynamic choices from the current form context via `POST {path}/_options/{resource}/{field_path}` (up to 200 choices) and re-fetches automatically whenever fields listed in `.depends_on(..)` change.

:::showcase field-select

## Usage {#usage}

```rust check="Select,make,label,options,relationship,searchable,required,default"
let status = Select::make(Order::status)
    .label("Status")
    .options([
        ("new", "Pending"),
        ("ship", "Shipping"),
        ("paid", "Paid"),
        ("cancel", "Cancelled"),
    ])
    .default("new")
    .required();

let category = Select::make(Product::category_id)
    .label("Category")
    .relationship(Category::name)
    .searchable()
    .required();
```

## Options {#options}

### `make` {#make}

Creates a select control bound to an enum-like string column or foreign-key column.

```rust check="Select,make"
Select::make(Product::category_id)
```

### `options` {#options}

Embeds static `(value, label)` pairs directly in `_schema` without calling `_options`.

```rust check="Select,make,options"
Select::make(Order::status).options([("new", "Pending"), ("paid", "Paid")])
```

### `relationship` {#relationship}

Links a foreign key to the title column of a related model. `Panel::check` verifies that the target model has a registered resource in the panel, and writes reject any foreign key outside the target resource's `query(user)` with `422`.

```rust check="Select,make,relationship"
Select::make(Product::category_id).relationship(Category::name)
```

### `options_using` and `depends_on` {#options-using}

Computes dynamic choices on the server for a non-relationship `Select` (both `Select::make(..)` and `Select::make_untyped(..)`). When `.depends_on(["..."])` is declared, whenever any listed sibling field in the same scope changes, the renderer sends `POST {path}/_options/{resource}/{field_path}` (the server applies case- and Vietnamese-accent-insensitive filtering on `label` for `q`, capped at 200 choices).

Shop example — dependent option-group fields inside a `Repeater`:

{{snippet:product-dependent-options}}

The callback receives `OptionsContext<U>` with:

| Field | Contents |
| --- | --- |
| `user`, `locale` | The signed-in user (`Arc<U>`) and active panel `Locale` |
| `record` | `Option<String>` key of the record being edited or acted on; set only after `can_update` (edit form) or `can_run` (single-record action) passes |
| `form` | `Map<String, Value>` holding the current form or dialog values (client-supplied for filtering during `POST _options`; server-normalized when re-validating on save) |
| `item` | `Option<Map<String, Value>>` enclosing `Repeater` item when inside a repeater |
| `item_index` | `Vec<usize>` 0-based path of the enclosing repeater item (for example `[1]` or `[1, 0]`); empty outside a repeater |
| `q` | Search query typed by the user (empty when re-validating on save) |

Placement rules and save-time re-validation:

- **Where allowed:** resource forms, both `Repeater` levels, and custom action dialogs; **not** allowed in `RelationManager` forms (`Panel::check` refuses to boot).
- **Mutually exclusive:** cannot be combined with static `.options(..)` or `.relationship(..)`; `.depends_on(..)` must list 1–10 distinct real fields in the same scope and cannot target itself.
- **Re-validation on save:** on `_records` create/update (including both `Repeater` levels) and custom `_action` dialogs, the server re-runs the callback for every visible, unlocked `options_using` field with a non-empty value (empty values are left to `required`). A value outside the returned list answers `422` at the field's path (such as `option_groups.1.show_if_value`); a callback error is logged and answers `500` without leaking details.

### `searchable` {#searchable}

Enables live query filtering (`?q=`) on relationship `Combobox` controls.

```rust check="Select,make,relationship,searchable"
Select::make(Product::category_id).relationship(Category::name).searchable()
```

### `default` {#default}

Pre-selects a string option key on `{path}/{slug}/create`.

```rust check="Select,make,default"
Select::make(Order::status).default("new")
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Supports every shared Tinoleaf form field modifier.

```rust check="Select,make,label,required,disabled,hint,placeholder,column_span_full"
Select::make(Product::category_id)
    .label("Product category")
    .placeholder("Choose a category")
    .hint("Shows only categories visible to your account.")
    .required()
    .column_span_full()
```

## Testing {#testing}

Assert scoped option lookup on `_options`:

```rust check="get,acting_as,assert_ok"
let opts = app
    .get("/admin/_options/products/category_id?q=banh")
    .acting_as(&admin)
    .await;
opts.assert_ok();
```

:::cards
- tables/select-filter | SelectFilter | Dropdown, chip strip, and relationship filter for list tables.
- resources/scoping | Row scoping | How foreign-key writes are checked against the target resource's `query(user)`.
:::
