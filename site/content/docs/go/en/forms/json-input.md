---
title: JsonInput & JsonEntry
navTitle: JsonInput & JsonEntry
groupTitle: Fields
description: Go JSON form field NewJSONInput and read-only infolist entry NewJSONEntry with locale-aware syntax errors, a 65536-byte cap, and 2-space pretty formatting.
order: 40.86
---

`tinoleaf.NewJSONInput` edits structured JSON values on create and edit forms, while `tinoleaf.NewJSONEntry` displays JSON read-only on infolist view pages. Both work consistently across SQLite, PostgreSQL, and MySQL / MariaDB.

## Form usage (`NewJSONInput`) {#json-input}

{{go-snippet:product-json-input}}

## Infolist usage (`NewJSONEntry`) {#json-entry}

`NewJSONEntry` is also the standard way to render a `NewRepeater` column on a read-only view page (there is no separate repeater entry):

{{go-snippet:product-json-entry}}

## Supported field types {#supported-column-types}

`tinoleaf.NewJSONInput(&m.Col)` and `tinoleaf.NewJSONEntry(&m.Col)` validate field types at boot (`tinoleaf.New`):

- `json.RawMessage` and `*json.RawMessage`
- `string` and `*string`
- `db.JSON[T]` and `*db.JSON[T]` (for example `*db.JSON[json.RawMessage]`)

Inside custom action dialogs without a backing model, use `tinoleaf.NewInputJSON("payload")`.

## Options {#options}

### `Rows` {#rows}

Sets the editor height in lines (`4..=30`; `tinoleaf.New` refuses values outside that range at startup).

```go check="NewJSONInput,Label,Rows"
tinoleaf.NewJSONInput(&p.Specs).
	Label("Technical specifications").
	Rows(8)
```

### `Default` {#default}

Sets a default JSON string for create forms (`tinoleaf.New` parses it at startup and stops boot if invalid).

```go check="NewJSONInput,Default"
tinoleaf.NewJSONInput(&p.Specs).Default("{}")
```

### `Placeholder` on `NewJSONEntry` {#placeholder}

Sets the fallback text displayed on the view page when the field is `nil`.

```go check="NewJSONEntry,Label,Placeholder"
tinoleaf.NewJSONEntry(&p.Specs).
	Label("Technical specifications").
	Placeholder("Not set")
```

## Validation, size limit, and formatting {#validation-and-formatting}

- **Reading (`_records/{resource}/{key}` and `_infolist/{resource}/{key}`):** the server returns the JSON value formatted with 2-space indentation; `nil` stays `null`.
- **Empty input on save:** an empty or whitespace-only string is treated as empty (`null`), triggering `rule.Required` in `Rules()` when declared.
- **Invalid JSON syntax:** returns `422` keyed to the field in `Panel.Locale` (`"Invalid JSON at line X, column Y."` for `tinoleaf.En`, `"Nội dung JSON không hợp lệ ở dòng X, cột Y."` for `tinoleaf.Vi`).
- **Size limit:** capped at `65536` bytes; larger payloads return `422` (`"JSON content may not exceed 65536 bytes."`).
- **Compact storage:** before calling `ValidateInto`, the server parses and serializes compact JSON instead of storing raw user whitespace.

## Testing {#testing}

```go check="ActingAs,PostJSON,AssertStatus"
client.ActingAs(adminUser).
	PostJSON("/admin/_records/products", map[string]any{
		"name":  "Cake",
		"specs": "{bad",
	}).
	AssertStatus(422)
```

:::cards
- forms/repeater | Repeater | Structured lists up to 2 levels deep, displayed read-only with `NewJSONEntry`.
- forms/fields | Fields | Review all fifteen field constructors, `VisibleWhen`, and `DisabledWhen`.
- infolists | Infolists | Organize read-only detail pages with all eight entry builders.
:::
