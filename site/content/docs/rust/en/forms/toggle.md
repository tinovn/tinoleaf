---
title: Toggle
navTitle: Toggle
groupTitle: Fields
description: Typed boolean switch for BoolValue columns in Rust, rendered as a full-width horizontal FieldRow with label, hint, and accessible Switch.
order: 40.4
---

`Toggle` binds to any `BoolValue` column (`bool` or `Option<bool>`). The renderer draws a horizontal `FieldRow` (label and hint on the left, `Switch` on the right, spanning the full grid row) so clicking the label toggles the control directly.

:::showcase field-toggle

## Usage {#usage}

```rust check="Toggle,make,label,hint,default"
Toggle::make(Product::is_visible)
    .label("Visible in the shop")
    .hint("Turn off to hide this bakery item without deleting it.")
    .default(true)
```

## Options {#options}

### `make` {#make}

Creates a switch bound to a `bool` or `Option<bool>` column (passing a non-boolean column fails `cargo build`).

```rust check="Toggle,make"
Toggle::make(Product::is_visible)
```

### `default` {#default}

Sets the initial boolean state (`true` or `false`) on `{path}/{slug}/create`.

```rust check="Toggle,make,default"
Toggle::make(Product::is_visible).default(true)
```

### `label`, `hint`, `disabled`, `required`, `placeholder`, `column_span_full` {#common}

Configures the label, helper text below the label, read-only state, and explicit full-row span.

```rust check="Toggle,make,label,hint,disabled,required,placeholder,column_span_full"
Toggle::make(Product::is_visible)
    .label("Published")
    .hint("Takes effect immediately upon saving.")
    .column_span_full()
```

## Testing {#testing}

```rust check="patch,acting_as,json,assert_ok"
app.patch("/admin/_records/products/1")
    .acting_as(&admin)
    .json(serde_json::json!({ "is_visible": false }))
    .await
    .assert_ok();
```

:::cards
- tables/toggle-column | ToggleColumn | Read-only boolean switch column in list tables.
- tables/ternary-filter | TernaryFilter | Three-state All / True / False filter for boolean columns.
:::
