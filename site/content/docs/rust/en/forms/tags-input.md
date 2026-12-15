---
title: TagsInput
navTitle: TagsInput
groupTitle: Fields
description: Free-text tags input builder in Rust paired with ChipSelect suggestions, Vietnamese IME safety, and per-tag length caps.
order: 40.84
---

`TagsInput` stores free-form string lists in a JSON column (`Json<Vec<String>>` or `Vec<String>`). Operators can toggle quick-pick suggestions rendered with Tino UI `ChipSelect` or type custom tags confirmed with `Enter` or `,` (guarded against premature commits while an IME is composing) and remove the last tag with `Backspace`.

:::showcase field-tags

## Usage {#usage}

```rust check="TagsInput,make,label,suggestions,max_items,max_tag_length,default"
let options = TagsInput::make(Product::options)
    .label("Serving options")
    .suggestions(["Message", "Candles", "Gift box", "Express delivery"])
    .max_items(6)
    .max_tag_length(32)
    .default(["Message", "Candles"]);
```

## Options {#options}

### `make` {#make}

Creates a tags field bound to a column implementing `StringListValue` (`Vec<String>`, `Option<Vec<String>>`, `Json<Vec<String>>`, `Option<Json<Vec<String>>>`). Passing an integer or scalar string column fails at compile time.

```rust check="TagsInput,make"
TagsInput::make(Product::options)
```

### `suggestions` {#suggestions}

Renders clickable `ChipSelect` suggestions beneath the tag box so operators can toggle common values while preserving custom tags.

```rust check="TagsInput,make,suggestions"
TagsInput::make(Product::options).suggestions(["Message", "Candles", "Gift box", "Express delivery"])
```

### `max_items` and `max_tag_length` {#bounds}

Caps the tag count (`1..=100`) and each tag's Unicode character length (`>= 1`). Keep these aligned with your `#[validate]` rules on the input struct.

```rust check="TagsInput,make,max_items,max_tag_length"
TagsInput::make(Product::options).max_items(6).max_tag_length(32)
```

### `default` {#default}

Pre-populates tags on `{path}/{slug}/create`.

```rust check="TagsInput,make,default"
TagsInput::make(Product::options).default(["Message", "Candles"])
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Supports every shared Tinoleaf form field modifier (`TagsInput` spans full width by default in a two-column form).

```rust check="TagsInput,make,label,required,disabled,hint,placeholder,column_span_full"
TagsInput::make(Product::options)
    .label("Serving options")
    .placeholder("Type an option and press Enter")
    .hint("Up to 6 tags, 32 characters each.")
    .required()
    .column_span_full()
```

## Testing {#testing}

Verify `max_items` and `max_tag_length` bounds with the shared helper:

```rust check="validate_string_list"
tinoleaf::value::validate_string_list(&["Message".into(), "Dry ice".into()], None, Some(6), Some(32))?;
```

:::cards
- forms/multi-select | MultiSelect | Use when values must come from fixed choices or a related resource.
- forms/validation | Validation | Align server-side input validation rules with form field bounds.
:::
