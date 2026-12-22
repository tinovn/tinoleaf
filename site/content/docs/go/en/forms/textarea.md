---
title: Textarea
navTitle: Textarea
groupTitle: Fields
description: Full-width multi-line text input for TextValue fields in Go with an automatic live character counter when MaxLength is set.
order: 40.2
---

`tinoleaf.NewTextarea` accepts a `TextValue` field pointer (`string` or `*string`), spans the full row inside a two-column `FormGrid`, and automatically displays a live character counter whenever `.MaxLength(..)` is configured.

:::showcase field-textarea

## Usage {#usage}

```go check="NewTextarea,Label,Placeholder,Hint,Rows,MaxLength"
tinoleaf.NewTextarea(&p.Description).
	Label("Description").
	Placeholder("Ingredients, flavor notes, and storage tips...").
	Hint("Displayed on the storefront product detail page.").
	Rows(4).
	MaxLength(10_000)
```

## Options {#options}

### `NewTextarea` {#new-textarea}

Creates a multi-line textarea bound to a `string` or `*string` field pointer.

```go check="NewTextarea"
tinoleaf.NewTextarea(&p.Description)
```

### `Label`, `Required`, `Disabled` {#state}

Configures the visible label, required indicator, or read-only disabled state.

```go check="NewTextarea,Label,Required,Disabled"
tinoleaf.NewTextarea(&o.Note).Label("Order notes").Required()
tinoleaf.NewTextarea(&o.Note).Disabled()
```

### `Hint`, `Placeholder`, `ColumnSpanFull` {#assist}

Adds accessible helper text, empty placeholder copy, or an explicit full-width span.

```go check="NewTextarea,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewTextarea(&p.Description).
	Placeholder("Write a description...").
	Hint("Up to 500 characters.").
	ColumnSpanFull()
```

### `Rows` {#rows}

Sets the visible height in text rows (defaults to `4`).

```go check="NewTextarea,Rows"
tinoleaf.NewTextarea(&p.Description).Rows(6)
```

### `MaxLength` and `CharacterCount` {#max-length}

Sets the maximum Unicode character count and enables the live `{count} / {max_length}` code-point counter by default. Call `.CharacterCount(false)` to hide the counter:

```go check="NewTextarea,MaxLength,CharacterCount"
tinoleaf.NewTextarea(&p.Description).MaxLength(500)
tinoleaf.NewTextarea(&o.Note).MaxLength(300).CharacterCount(false)
```

### `Default` {#default}

Pre-fills default text on the create form.

```go check="NewTextarea,Default"
tinoleaf.NewTextarea(&o.Note).Default("Deliver during business hours.")
```

## Testing {#testing}

```go check="ActingAs,PatchJSON,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/products/1", map[string]any{
		"description": "Baked fresh every morning.",
	}).
	AssertOK()
```

:::cards
- forms/text-input | TextInput | Single-line text input for names, emails, SKUs, and URLs.
- forms/section | Section | Group `NewTextInput` and `NewTextarea` inside a titled main section.
:::
