---
title: Textarea
navTitle: Textarea
groupTitle: Fields
description: Full-width multi-line text input for TextValue columns in Rust with an automatic live character counter when max_length is set.
order: 40.2
---

`Textarea` binds to any `TextValue` column (`String` or `Option<String>`), spans the full row inside a two-column `FormGrid`, and automatically displays a live character counter whenever `.max_length(..)` is configured.

:::showcase field-textarea

## Usage {#usage}

```rust check="Textarea,make,label,rows,max_length,placeholder,hint"
Textarea::make(Product::description)
    .label("Description")
    .placeholder("Ingredients, flavor notes, and storage tips...")
    .hint("Displayed on the storefront product detail page.")
    .rows(4)
    .max_length(10_000)
```

## Options {#options}

### `make` {#make}

Creates a multi-line textarea bound to a `String` or `Option<String>` column.

```rust check="Textarea,make"
Textarea::make(Product::description)
```

### `label`, `required`, `disabled` {#state}

Configures the visible label, required indicator, or read-only disabled state.

```rust check="Textarea,make,label,required,disabled"
Textarea::make(Order::note).label("Order notes").required();
Textarea::make(Order::note).disabled();
```

### `hint`, `placeholder`, `column_span_full` {#assist}

Adds accessible helper text, empty placeholder copy, or an explicit full-width span (`Textarea` already spans full width by default).

```rust check="Textarea,make,hint,placeholder,column_span_full"
Textarea::make(Product::description)
    .placeholder("Write a description...")
    .hint("Up to 500 characters.")
    .column_span_full()
```

### `rows` {#rows}

Sets the visible height in text rows (defaults to `4`).

```rust check="Textarea,make,rows"
Textarea::make(Product::description).rows(6)
```

### `max_length` and `character_count` {#max-length}

Sets the maximum Unicode character count and enables the live `{count} / {max_length}` code-point counter by default. Call `.character_count(false)` to hide the counter:

```rust check="Textarea,make,max_length,character_count"
Textarea::make(Product::description).max_length(500);
Textarea::make(Order::note).max_length(300).character_count(false);
```

### `default` {#default}

Pre-fills default text on the create form.

```rust check="Textarea,make,default"
Textarea::make(Order::note).default("Deliver during business hours.")
```

## Testing {#testing}

```rust check="patch,acting_as,json,assert_ok"
app.patch("/admin/_records/products/1")
    .acting_as(&admin)
    .json(serde_json::json!({ "description": "Baked fresh every morning." }))
    .await
    .assert_ok();
```

:::cards
- forms/text-input | TextInput | Single-line text input for names, emails, SKUs, and URLs.
- forms/section | Section | Group `TextInput` and `Textarea` inside a titled main section.
:::
