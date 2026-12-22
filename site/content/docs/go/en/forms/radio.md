---
title: Radio
navTitle: Radio
groupTitle: Fields
description: Single-choice vertical radio list, Tino UI RadioCards, or compact ChoiceButtons with icons and semantic colors in Go.
order: 40.83
---

`tinoleaf.NewRadio` lets users pick one value while seeing every option up front. Call `.Cards()` to render Tino Design System `RadioCards` (automatically spanning full width in a two-column form), call `.Buttons()` to render compact `ChoiceButtons` with optional icons and semantic colors (`1..=6` options), or omit both for a vertical radiogroup with Arrow and `Space` keyboard support.

:::showcase field-radio

## Usage {#usage}

```go check="NewRadio,Label,OptionWithDescription,Cards,Default,Required"
tier := tinoleaf.NewRadio(&c.Tier).
	Label("Customer tier").
	OptionWithDescription("regular", "Regular", "Standard 1% loyalty points").
	OptionWithDescription("vip", "VIP", "Birthday gift and free nearby delivery").
	OptionWithDescription("new", "New", "Registered within the last 30 days").
	Cards().
	Default("regular").
	Required()
```

## Options {#options}

### `NewRadio` {#new-radio}

Creates a radio field bound to any single-value model field pointer (just like `NewSelect`).

```go check="NewRadio"
tinoleaf.NewRadio(&c.Tier)
```

### `Option`, `OptionWithDescription`, `Options`, `OptionsWithDescription` {#options}

Adds single-choice options with or without helper descriptions. Boot validation requires at least one option.

```go check="NewRadio,Option,OptionWithDescription"
tinoleaf.NewRadio(&c.Tier).
	Option("regular", "Regular").
	Option("vip", "VIP")

tinoleaf.NewRadio(&c.Tier).
	OptionWithDescription("regular", "Regular", "Standard 1% loyalty points").
	OptionWithDescription("vip", "VIP", "Birthday gift and free nearby delivery")
```

### `Cards` {#cards}

Renders the choices as Tino Design System `RadioCards` and spans full width automatically in a two-column form.

```go check="NewRadio,OptionWithDescription,Cards"
tinoleaf.NewRadio(&c.Tier).
	OptionWithDescription("regular", "Regular", "Standard 1% loyalty points").
	OptionWithDescription("vip", "VIP", "Birthday gift and free nearby delivery").
	Cards()
```

### `Buttons` and `OptionButton` {#buttons}

Call `.Buttons()` to render `1..=6` choices as Tino Design System `ChoiceButtons` with optional `schema.Icon` and semantic `schema.Color` accents (mutually exclusive with `.Cards()`, verified at boot while keeping identical server choice validation). Add options concisely with `.OptionButton(..)` or pass `schema.ChoiceWithDescription` structs to `.OptionsWithDescription(..)`:

```go check="NewInputRadio,NewRadio,Buttons,OptionButton,OptionsWithDescription,ChoiceWithDescription,IconBlocks,IconList,IconTag,IconCrown,IconCube,ColorInfo,ColorNeutral,ColorWarning"
display := tinoleaf.NewInputRadio("display", "Display style").
	Buttons().
	OptionButton("buttons", "Buttons", schema.IconBlocks, schema.ColorInfo).
	OptionButton("dropdown", "Dropdown", schema.IconList, schema.ColorNeutral).
	OptionButton("swatch", "Swatches", schema.IconTag, schema.ColorWarning)

mode := tinoleaf.NewRadio(&p.SKU).
	Buttons().
	OptionsWithDescription(
		schema.ChoiceWithDescription{
			Value:       "featured",
			Label:       "Featured",
			Description: "Pinned at the top of the catalog",
			Icon:        schema.IconCrown,
			Color:       schema.ColorWarning,
		},
		schema.ChoiceWithDescription{
			Value: "standard",
			Label: "Standard",
			Icon:  schema.IconCube,
			Color: schema.ColorNeutral,
		},
	)
```

### `Default` {#default}

Pre-selects a string option key on `{path}/{slug}/create`.

```go check="NewRadio,Option,Default"
tinoleaf.NewRadio(&c.Tier).
	Option("regular", "Regular").
	Option("vip", "VIP").
	Default("regular")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Supports every shared Tinoleaf Go form field modifier.

```go check="NewRadio,Option,Label,Required,Disabled,Hint,ColumnSpanFull"
tinoleaf.NewRadio(&c.Tier).
	Option("regular", "Regular").
	Option("vip", "VIP").
	Label("Customer tier").
	Hint("Applied automatically to future orders.").
	Required().
	ColumnSpanFull()
```

## Testing {#testing}

Build a card-styled `NewRadio` field:

```go check="NewRadio,Option,Cards,Required"
field := tinoleaf.NewRadio(&c.Tier).
	Option("regular", "Regular").
	Option("vip", "VIP").
	Cards().
	Required()
```

:::cards
- forms/select | Select | Use a compact dropdown for long lists or remote relationships.
- forms/checkbox-list | CheckboxList | Use a checklist when multiple options may be picked together.
:::
