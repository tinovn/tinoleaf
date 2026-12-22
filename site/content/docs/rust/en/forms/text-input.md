---
title: TextInput
navTitle: TextInput
groupTitle: Fields
description: Typed single-line text input for TextValue model columns in Rust, supporting email, phone, URL, monospace codes, max length, and unit suffixes.
order: 40.1
---

`TextInput` binds to any `Column<M, T>` implementing `TextValue` (`String` or `Option<String>`). In the browser, the renderer draws the Tino Design System v2 `TextInput` control; empty strings submit as `null` so server validation rules or database defaults apply cleanly.

:::showcase field-text

## Usage {#usage}

```rust check="Form,Section,TextInput,make,label,required,max_length,mono,placeholder,hint"
Form::new().section(
    Section::make("Basic details")
        .field(
            TextInput::make(Product::name)
                .label("Product name")
                .placeholder("Enter bakery item name")
                .required()
                .max_length(160),
        )
        .field(
            TextInput::make(Product::sku)
                .label("SKU")
                .mono()
                .hint("Uppercase ASCII code, up to 40 characters.")
                .required()
                .max_length(40),
        ),
)
```

## Options {#options}

### `make` {#make}

Creates a text input bound to a `String` or `Option<String>` model column; derives a default title-cased label from the column name until `.label(..)` is set.

```rust check="TextInput,make"
TextInput::make(Product::name)
```

### `label` {#label}

Sets the visible field label and accessible control name (`aria-label`).

```rust check="TextInput,make,label"
TextInput::make(Product::name).label("Product name")
```

### `required` {#required}

Marks the control as required in the UI (`aria-required="true"`). Pair with a required field on `CreateInput` for server enforcement.

```rust check="TextInput,make,required"
TextInput::make(Product::name).required()
```

### `disabled` {#disabled}

Renders the input as read-only in the browser. Omit the field from `UpdateInput` as well so it cannot be modified over HTTP.

```rust check="TextInput,make,disabled"
TextInput::make(Product::sku).disabled()
```

### `hint` {#hint}

Displays helper text beneath the control, linked automatically via `aria-describedby`.

```rust check="TextInput,make,hint"
TextInput::make(Product::sku).hint("Format BK-XXXX; keep stable once published.")
```

### `placeholder` {#placeholder}

Sets placeholder text shown while the input is empty.

```rust check="TextInput,make,placeholder"
TextInput::make(Product::name).placeholder("e.g. Bánh kem dâu 20 cm")
```

### `column_span_full` {#column-span-full}

Spans both columns inside a section's two-column `FormGrid`.

```rust check="TextInput,make,column_span_full"
TextInput::make(Product::name).column_span_full()
```

### `email`, `tel`, `url` {#input-modes}

Switches the HTML input mode to `type="email"`, `type="tel"`, or `type="url"` (`url` inputs automatically span the full grid width).

```rust check="TextInput,make,email,tel,url"
let email = TextInput::make(Customer::email).email();
let phone = TextInput::make(Customer::phone).tel();
let website = TextInput::make(Customer::website).url();
```

### `max_length` and `character_count` {#max-length}

Sets the maximum Unicode character length (pair with `max_length` in `#[validate(..)]` on the server) and automatically displays a live `{count} / {max_length}` counter in the field header (highlighting overflow without silently truncating pasted text so operators can edit before saving). Call `.character_count(false)` to hide the counter:

```rust check="TextInput,make,max_length,character_count"
TextInput::make(Product::name).max_length(120);
TextInput::make(Product::sku).max_length(40).character_count(false);
```

### `mono` {#mono}

Renders typed text in `JetBrains Mono` for SKUs, order codes, or URL slugs.

```rust check="TextInput,make,mono"
TextInput::make(Product::sku).mono()
```

### `suffix` {#suffix}

Renders a fixed unit or domain suffix at the trailing edge of the input box.

```rust check="TextInput,make,suffix"
TextInput::make(Category::slug).suffix(".vn")
```

### `default` {#default}

Pre-fills an initial string value on `{path}/{slug}/create`.

```rust check="TextInput,make,default"
TextInput::make(Product::sku).default("BK-")
```

## Testing {#testing}

Verify the field node in `_schema` and assert server `422` validation errors on `_records`:

```rust check="get,post,acting_as,json,assert_ok,assert_status"
let schema = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
schema.assert_ok();

let invalid = app
    .post("/admin/_records/products")
    .acting_as(&admin)
    .json(serde_json::json!({ "name": "", "sku": "BK-0142" }))
    .await;
invalid.assert_status(422);
```

:::cards
- forms/textarea | Textarea | Multi-line text input with optional character counter.
- forms/validation | Validation | Enforce `required`, `max_length`, and `unique` rules on `CreateInput` and `UpdateInput`.
:::
