---
title: CheckboxList
navTitle: CheckboxList
groupTitle: Fields
description: Multi-choice checklist builder in Rust with 1–3 responsive columns, per-option helper descriptions, and a Select all toggle.
order: 40.82
---

`CheckboxList` displays every option directly on the form so operators can scan and toggle multiple items quickly. It spans full width by default inside a two-column form grid, supports 1–3 responsive columns, arrow-key focus movement, and an optional "Select all / Deselect all" toggle.

:::showcase field-checkbox-list

## Usage {#usage}

```rust check="CheckboxList,make,label,options_with_description,columns,bulk_toggleable,min_items,max_items,default"
let channels = CheckboxList::make(Product::channels)
    .label("Sales channels")
    .options_with_description([
        ("web", "Storefront website", "Same-day online delivery"),
        ("pos", "Bakery counter", "Sold directly at the counter"),
        ("delivery", "Delivery apps", "Synced to courier partner menus"),
    ])
    .columns(2)
    .bulk_toggleable()
    .min_items(1)
    .max_items(3)
    .default(["web", "pos"]);
```

## Options {#options}

### `make` {#make}

Creates a checklist bound to a column implementing `StringListValue` (`Vec<String>`, `Option<Vec<String>>`, `Json<Vec<String>>`, `Option<Json<Vec<String>>>`).

```rust check="CheckboxList,make"
CheckboxList::make(Product::channels)
```

### `options` and `options_with_description` {#options}

Declares `(value, label)` choices or `(value, label, description)` choices with helper text. `Panel::check` requires at least one option.

```rust check="CheckboxList,make,options,options_with_description"
CheckboxList::make(Product::channels).options([("web", "Website"), ("pos", "Counter")]);

CheckboxList::make(Product::channels).options_with_description([
    ("web", "Storefront website", "Same-day online delivery"),
    ("pos", "Bakery counter", "Sold directly at the counter"),
]);
```

### `columns` {#columns}

Lays options out in `1`, `2`, or `3` columns on wider screens (collapsing cleanly on mobile). `Panel::check` rejects values outside `1..=3`.

```rust check="CheckboxList,make,options,columns"
CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Counter")])
    .columns(2)
```

### `bulk_toggleable` {#bulk-toggleable}

Displays a "Select all / Deselect all" button directly above the checklist.

```rust check="CheckboxList,make,options,bulk_toggleable"
CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Counter")])
    .bulk_toggleable()
```

### `min_items`, `max_items`, and `default` {#bounds}

Caps checked items within `1..=100` and pre-selects values on `{path}/{slug}/create`.

```rust check="CheckboxList,make,options,min_items,max_items,default"
CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Counter")])
    .min_items(1)
    .max_items(2)
    .default(["web"])
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Supports every shared Tinoleaf form field modifier.

```rust check="CheckboxList,make,options,label,required,disabled,hint,column_span_full"
CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Counter")])
    .label("Sales channels")
    .hint("Pick at least one channel where customers can order.")
    .required()
    .column_span_full()
```

## Testing {#testing}

Validate checklist options and column counts during `Panel::check`:

```rust check="CheckboxList,make,options,columns"
let field = CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Counter")])
    .columns(2);
```

:::cards
- forms/multi-select | MultiSelect | Compact multi-value picker for longer lists or remote search.
- forms/radio | Radio | Single-choice vertical radio group or RadioCards.
:::
