---
title: Radio
navTitle: Radio
groupTitle: Fields
description: Single-choice vertical radio list or Tino UI RadioCards builder in Go with per-option descriptions.
order: 40.83
---

`tinoleaf.NewRadio` lets users pick one value while seeing every option and its explanation up front. Call `.Cards()` to render Tino Design System `RadioCards` (automatically spanning full width in a two-column form), or omit it for a vertical radiogroup with Arrow and `Space` keyboard support.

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
