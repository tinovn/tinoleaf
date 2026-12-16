---
title: JsonInput & JsonEntry
navTitle: JsonInput & JsonEntry
groupTitle: Fields
description: JSON form field builder JsonInput and read-only infolist entry JsonEntry in Rust, with locale-aware syntax errors, a 65536-byte cap, and 2-space pretty formatting.
order: 40.86
---

`JsonInput` edits structured JSON values on create and edit forms, while `JsonEntry` displays JSON read-only on infolist view pages. Both work consistently across SQLite, PostgreSQL, and MySQL / MariaDB.

## Form usage (`JsonInput`) {#json-input}

{{snippet:product-json-input}}

## Infolist usage (`JsonEntry`) {#json-entry}

{{snippet:product-json-entry}}

## Supported column types {#supported-column-types}

Both `JsonInput::make(col)` and `JsonEntry::make(col)` check column types at compile time through the `JsonValue` trait:

- `serde_json::Value` and `Option<serde_json::Value>`
- `String` and `Option<String>`
- `laravel::db::Json<T>` and `Option<laravel::db::Json<T>>` (where `T: Serialize + DeserializeOwned`)

Inside custom action dialogs without a backing model (such as `Action::with_input`), use `JsonInput::make_untyped("payload")`.

## Options {#options}

### `rows` {#rows}

Sets the editor height in lines (`4..=30`; `Panel::check` refuses values outside that range at startup).

```rust check="JsonInput,make,label,rows"
JsonInput::make(Product::specs)
    .label("Technical specifications")
    .rows(8)
```

### `default` {#default}

Sets a default JSON string for create forms (`Panel::check` parses it at startup and stops boot if invalid).

```rust check="JsonInput,make,default"
JsonInput::make(Product::specs).default("{}")
```

### `placeholder` on `JsonEntry` {#placeholder}

Sets the fallback text displayed on the view page when the column is `null`.

```rust check="JsonEntry,make,label,placeholder"
JsonEntry::make(Product::specs)
    .label("Technical specifications")
    .placeholder("Not set")
```

## Validation, size limit, and formatting {#validation-and-formatting}

- **Reading (`_records/{resource}/{key}` and `_infolist/{resource}/{key}`):** the server returns the JSON value formatted with 2-space indentation; `null` stays `null`.
- **Empty input on save:** an empty or whitespace-only string is treated as empty (`null`), triggering `required` on `CreateInput`/`UpdateInput` when declared.
- **Invalid JSON syntax:** returns `422` keyed to the field in `panel.locale` (`"Invalid JSON at line X, column Y."` in English, `"Nội dung JSON không hợp lệ ở dòng X, cột Y."` in Vietnamese).
- **Size limit:** capped at `65536` bytes; larger payloads return `422` (`"JSON content may not exceed 65536 bytes."`).
- **Compact storage:** before passing the payload to `CreateInput` / `UpdateInput`, the server parses and serializes compact JSON instead of storing raw user whitespace.

## Testing {#testing}

```rust check="post_json,acting_as,assert_status"
app.post_json(
    "/admin/_records/products",
    serde_json::json!({ "name": "Cake", "specs": "{bad" }),
)
.acting_as(&admin)
.await
.assert_status(422);
```

:::cards
- forms/fields | Fields | Review all fifteen field builders, `visible_when`, and `disabled_when` conditional rules.
- forms/repeater | Repeater | Build 2-level repeatable sub-forms stored in JSON columns and displayed with `JsonEntry`.
- infolists | Infolists | Organize read-only detail pages with all eight entry builders.
:::
