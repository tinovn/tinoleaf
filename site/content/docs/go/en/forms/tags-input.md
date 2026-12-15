---
title: TagsInput
navTitle: TagsInput
groupTitle: Fields
description: Free-text tags input builder in Go paired with ChipSelect suggestions, Vietnamese IME safety, and per-tag length caps.
order: 40.84
---

`tinoleaf.NewTagsInput` stores free-form string lists in a JSON column (`db.JSON[[]string]` or `[]string`). Operators can toggle quick-pick suggestions rendered with Tino UI `ChipSelect` or type custom tags confirmed with `Enter` or `,` (guarded against premature commits while an IME is composing) and remove the last tag with `Backspace`.

:::showcase field-tags

## Usage {#usage}

```go check="NewTagsInput,Label,Suggestions,MaxItems,MaxTagLength,Default"
options := tinoleaf.NewTagsInput(&p.Options).
	Label("Serving options").
	Suggestions("Message", "Candles", "Gift box", "Express delivery").
	MaxItems(6).
	MaxTagLength(32).
	Default("Message", "Candles")
```

## Options {#options}

### `NewTagsInput` {#new-tags-input}

Creates a tags field bound to a field pointer satisfying `StringListValue` (`[]string`, `*[]string`, `db.JSON[[]string]`, `*db.JSON[[]string]`).

```go check="NewTagsInput"
tinoleaf.NewTagsInput(&p.Options)
```

### `Suggestions` {#suggestions}

Renders clickable `ChipSelect` suggestions beneath the tag box so operators can toggle common values while preserving custom tags.

```go check="NewTagsInput,Suggestions"
tinoleaf.NewTagsInput(&p.Options).Suggestions("Message", "Candles", "Gift box", "Express delivery")
```

### `MaxItems` and `MaxTagLength` {#bounds}

Caps the tag count (`1..=100`) and each tag's Unicode character length (`>= 1`). Keep these aligned with `rule.Max(..)` and `rule.Each(..)` inside `Rules()`.

```go check="NewTagsInput,MaxItems,MaxTagLength"
tinoleaf.NewTagsInput(&p.Options).MaxItems(6).MaxTagLength(32)
```

### `Default` {#default}

Pre-populates tags on `{path}/{slug}/create`.

```go check="NewTagsInput,Default"
tinoleaf.NewTagsInput(&p.Options).Default("Message", "Candles")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Supports every shared Tinoleaf Go form field modifier (`NewTagsInput` spans full width by default in a two-column form).

```go check="NewTagsInput,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewTagsInput(&p.Options).
	Label("Serving options").
	Placeholder("Type an option and press Enter").
	Hint("Up to 6 tags, 32 characters each.").
	Required().
	ColumnSpanFull()
```

## Testing {#testing}

Verify tag count and per-tag character bounds with the shared Go helper:

```go check="ValidateStringList"
err := tinoleaf.ValidateStringList([]string{"Message", "Dry ice"}, 0, 6, 32)
```

:::cards
- forms/multi-select | MultiSelect | Use when values must come from fixed choices or a related resource.
- forms/validation | Validation | Align server-side `validation.For` rules with form field bounds.
:::
