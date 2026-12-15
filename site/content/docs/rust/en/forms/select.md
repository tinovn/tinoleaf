---
title: Select
navTitle: Select
groupTitle: Fields
description: Static dropdown or remote belongs_to Combobox in Rust, enforcing the target resource's row scope and view_any policy on reads and writes.
order: 40.3
---

`Select` operates in two modes: with static `.options(..)`, the renderer draws a `SelectInput` dropdown; with `.relationship(Target::title)`, the renderer draws a searchable `Combobox` backed by `GET {path}/_options/{resource}/{field}` (up to 50 choices scoped through `TargetResource::query(user)` and `can_view_any`).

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
