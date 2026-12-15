---
title: Toggle
navTitle: Toggle
groupTitle: Fields
description: Typed boolean switch for BoolValue fields in Go, rendered as a full-width horizontal FieldRow with label, hint, and accessible Switch.
order: 40.4
---

`tinoleaf.NewToggle` accepts a `BoolValue` field pointer (`bool` or `*bool`). The renderer draws a horizontal `FieldRow` (label and hint on the left, `Switch` on the right, spanning the full grid row) so clicking the label toggles the control directly.

:::showcase field-toggle

## Usage {#usage}

```go check="NewToggle,Label,Hint,Default"
tinoleaf.NewToggle(&p.IsVisible).
	Label("Visible in the shop").
	Hint("Turn off to hide this bakery item without deleting it.").
	Default(true)
```

## Options {#options}

### `NewToggle` {#new-toggle}

Creates a switch bound to a `bool` or `*bool` field pointer (passing a non-boolean field fails `go build`).

```go check="NewToggle"
tinoleaf.NewToggle(&p.IsVisible)
```

### `Default` {#default}

Sets the initial boolean state (`true` or `false`) on `{path}/{slug}/create`.

```go check="NewToggle,Default"
tinoleaf.NewToggle(&p.IsVisible).Default(true)
```

### `Label`, `Hint`, `Disabled`, `Required`, `Placeholder`, `ColumnSpanFull` {#common}

Configures the label, helper text below the label, read-only state, and explicit full-row span.

```go check="NewToggle,Label,Hint,Disabled,Required,Placeholder,ColumnSpanFull"
tinoleaf.NewToggle(&p.IsVisible).
	Label("Published").
	Hint("Takes effect immediately upon saving.").
	ColumnSpanFull()
```

## Testing {#testing}

```go check="ActingAs,PatchJSON,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/products/1", map[string]any{
		"is_visible": false,
	}).
	AssertOK()
```

:::cards
- tables/toggle-column | ToggleColumn | Read-only boolean switch column in Go list tables.
- tables/ternary-filter | TernaryFilter | Three-state All / True / False filter for boolean fields.
:::
