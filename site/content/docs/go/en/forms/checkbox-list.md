---
title: CheckboxList
navTitle: CheckboxList
groupTitle: Fields
description: Multi-choice checklist builder in Go with 1–3 responsive columns, per-option helper descriptions, and a Select all toggle.
order: 40.82
---

`tinoleaf.NewCheckboxList` displays every option directly on the form so operators can scan and toggle multiple items quickly. It spans full width by default inside a two-column form grid, supports 1–3 responsive columns, arrow-key focus navigation, and an optional "Select all / Deselect all" toggle.

:::showcase field-checkbox-list

## Usage {#usage}

```go check="NewCheckboxList,Label,OptionWithDescription,Columns,BulkToggleable,MinItems,MaxItems,Default"
channels := tinoleaf.NewCheckboxList(&p.Channels).
	Label("Sales channels").
	OptionWithDescription("web", "Storefront website", "Same-day online delivery").
	OptionWithDescription("pos", "Bakery counter", "Sold directly at the counter").
	OptionWithDescription("delivery", "Delivery apps", "Synced to courier partner menus").
	Columns(2).
	BulkToggleable().
	MinItems(1).
	MaxItems(3).
	Default("web", "pos")
```

## Options {#options}

### `NewCheckboxList` {#new-checkbox-list}

Creates a checklist bound to a field pointer satisfying `StringListValue` (`[]string`, `*[]string`, `db.JSON[[]string]`, `*db.JSON[[]string]`).

```go check="NewCheckboxList"
tinoleaf.NewCheckboxList(&p.Channels)
```

### `Option`, `OptionWithDescription`, `Options`, `OptionsWithDescription` {#options}

Appends options with or without descriptions. Boot validation requires at least one option.

```go check="NewCheckboxList,Option,OptionWithDescription"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Counter")

tinoleaf.NewCheckboxList(&p.Channels).
	OptionWithDescription("web", "Storefront website", "Same-day online delivery").
	OptionWithDescription("pos", "Bakery counter", "Sold directly at the counter")
```

### `Columns` {#columns}

Lays out the checklist in `1`, `2`, or `3` columns on wider screens (collapsing cleanly on mobile). Values outside `1..=3` fail panel boot checks.

```go check="NewCheckboxList,Option,Columns"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Counter").
	Columns(2)
```

### `BulkToggleable` {#bulk-toggleable}

Displays a "Select all / Deselect all" toggle above the checklist.

```go check="NewCheckboxList,Option,BulkToggleable"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Counter").
	BulkToggleable()
```

### `MinItems`, `MaxItems`, and `Default` {#bounds}

Caps checked items within `1..=100` and pre-selects values on `{path}/{slug}/create`.

```go check="NewCheckboxList,Option,MinItems,MaxItems,Default"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Counter").
	MinItems(1).
	MaxItems(2).
	Default("web")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Supports every shared Tinoleaf Go form field modifier.

```go check="NewCheckboxList,Option,Label,Required,Disabled,Hint,ColumnSpanFull"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Counter").
	Label("Sales channels").
	Hint("Pick at least one channel where customers can order.").
	Required().
	ColumnSpanFull()
```

## Testing {#testing}

Construct a multi-column checklist with bulk toggling:

```go check="NewCheckboxList,Option,Columns,BulkToggleable"
field := tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Counter").
	Columns(2).
	BulkToggleable()
```

:::cards
- forms/multi-select | MultiSelect | Compact multi-value picker for longer lists or remote search.
- forms/radio | Radio | Single-choice vertical radio group or RadioCards.
:::
