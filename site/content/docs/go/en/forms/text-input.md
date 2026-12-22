---
title: TextInput
navTitle: TextInput
groupTitle: Fields
description: Typed single-line text input for TextValue model fields in Go, supporting email, phone, URL, monospace codes, max length, and unit suffixes.
order: 40.1
---

`tinoleaf.NewTextInput` accepts a pointer to any struct field satisfying `TextValue` (`string` or `*string`). In the browser, the renderer draws the Tino Design System v2 `TextInput` control; empty strings submit as `null` so server `Rules` or database defaults apply cleanly.

:::showcase field-text

## Usage {#usage}

```go check="NewForm,NewSection,NewTextInput,Label,Placeholder,Required,MaxLength,Mono,Hint"
tinoleaf.NewForm().Section(
	tinoleaf.NewSection("Basic details").
		Field(
			tinoleaf.NewTextInput(&p.Name).
				Label("Product name").
				Placeholder("Enter bakery item name").
				Required().
				MaxLength(160),
		).
		Field(
			tinoleaf.NewTextInput(&p.SKU).
				Label("SKU").
				Mono().
				Hint("Uppercase ASCII code, up to 40 characters.").
				Required().
				MaxLength(40),
		),
)
```

## Options {#options}

### `NewTextInput` {#new-text-input}

Creates a text input bound to a `string` or `*string` field pointer on the model prototype `p`.

```go check="NewTextInput"
tinoleaf.NewTextInput(&p.Name)
```

### `Label` {#label}

Sets the visible field label and accessible control name (`aria-label`).

```go check="NewTextInput,Label"
tinoleaf.NewTextInput(&p.Name).Label("Product name")
```

### `Required` {#required}

Marks the control as required in the UI (`aria-required="true"`). Pair with `.Required()` in your input struct's `Rules`.

```go check="NewTextInput,Required"
tinoleaf.NewTextInput(&p.Name).Required()
```

### `Disabled` {#disabled}

Renders the input as read-only in the browser; omit the field from your update input struct as well.

```go check="NewTextInput,Disabled"
tinoleaf.NewTextInput(&p.SKU).Disabled()
```

### `Hint` {#hint}

Displays helper text beneath the control, linked via `aria-describedby`.

```go check="NewTextInput,Hint"
tinoleaf.NewTextInput(&p.SKU).Hint("Format BK-XXXX; keep stable once published.")
```

### `Placeholder` {#placeholder}

Sets placeholder text shown while the input is empty.

```go check="NewTextInput,Placeholder"
tinoleaf.NewTextInput(&p.Name).Placeholder("e.g. Bánh kem dâu 20 cm")
```

### `ColumnSpanFull` {#column-span-full}

Spans both columns inside a section's two-column `FormGrid`.

```go check="NewTextInput,ColumnSpanFull"
tinoleaf.NewTextInput(&p.Name).ColumnSpanFull()
```

### `Email`, `Tel`, `URL` {#input-modes}

Switches the HTML input mode to `email`, `tel`, or `url` (`URL()` inputs automatically span the full row).

```go check="NewTextInput,Email,Tel,URL"
email := tinoleaf.NewTextInput(&c.Email).Email()
phone := tinoleaf.NewTextInput(&c.Phone).Tel()
website := tinoleaf.NewTextInput(&c.Website).URL()
```

### `MaxLength` and `CharacterCount` {#max-length}

Sets the maximum Unicode character length and automatically displays a live `{count} / {max_length}` counter in the field header (highlighting overflow without silently truncating pasted text so operators can edit before saving). Call `.CharacterCount(false)` to hide the counter:

```go check="NewTextInput,MaxLength,CharacterCount"
tinoleaf.NewTextInput(&p.Name).MaxLength(120)
tinoleaf.NewTextInput(&p.SKU).MaxLength(40).CharacterCount(false)
```

### `Mono` {#mono}

Renders typed text in `JetBrains Mono` for SKUs, order codes, or slugs.

```go check="NewTextInput,Mono"
tinoleaf.NewTextInput(&p.SKU).Mono()
```

### `Suffix` {#suffix}

Renders a fixed unit or suffix at the trailing edge of the input box.

```go check="NewTextInput,Suffix"
tinoleaf.NewTextInput(&cat.Slug).Suffix(".vn")
```

### `Default` {#default}

Pre-fills an initial string value on `{path}/{slug}/create`.

```go check="NewTextInput,Default"
tinoleaf.NewTextInput(&p.SKU).Default("BK-")
```

## Testing {#testing}

Verify the form schema and assert server `422` validation errors with `tests.New(t)`:

```go check="ActingAs,Get,PostJSON,AssertOK,AssertStatus"
admin := client.ActingAs(adminUser)
admin.Get("/admin/_schema?page=products/create").AssertOK()
admin.PostJSON("/admin/_records/products", map[string]any{
	"name": "",
	"sku":  "BK-0142",
}).AssertStatus(422)
```

:::cards
- forms/textarea | Textarea | Multi-line text input with optional character counter.
- forms/validation | Validation | Enforce `validation.For` rules on `CreateWith` and `UpdateWith`.
:::
