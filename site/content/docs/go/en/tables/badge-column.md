---
title: BadgeColumn
navTitle: BadgeColumn
groupTitle: Columns
description: Semantic status badge column in Go mapping raw record values to explicit labels across five schema.Color tones.
order: 50.4
---

`tinoleaf.NewBadgeColumn` maps raw record status strings to human-readable labels inside a `StatusBadge` styled with one of the five semantic `schema.Color` constants (`ColorSuccess`, `ColorWarning`, `ColorDanger`, `ColorInfo`, `ColorNeutral`), ensuring status is never communicated by color alone.

:::showcase column-badge

## Usage {#usage}

{{go-snippet:order-badge}}

## Options {#options}

### `NewBadgeColumn` {#new-badge-column}

Creates a badge column bound to a status field pointer on the model prototype.

```go check="NewBadgeColumn"
tinoleaf.NewBadgeColumn(&o.Status)
```

### `Option` {#option}

Registers one `(raw_value, display_label, schema.Color)` mapping. Chain `.Option(..)` for each domain state.

```go check="NewBadgeColumn,Option,ColorWarning,ColorInfo,ColorSuccess,ColorDanger,ColorNeutral"
tinoleaf.NewBadgeColumn(&o.Status).
	Option("new", "Pending", schema.ColorWarning).
	Option("ship", "Shipping", schema.ColorInfo).
	Option("paid", "Paid", schema.ColorSuccess).
	Option("cancel", "Cancelled", schema.ColorDanger).
	Option("draft", "Draft", schema.ColorNeutral)
```

### `Label`, `Sortable`, `HideBelow` {#common}

Sets the column header, enables sorting on the underlying status field, and hides below `schema.BreakpointMd`, `schema.BreakpointLg`, or `schema.BreakpointXl`.

```go check="NewBadgeColumn,Label,Sortable,HideBelow,BreakpointMd"
tinoleaf.NewBadgeColumn(&o.Status).
	Label("Status").
	Sortable().
	HideBelow(schema.BreakpointMd)
```

### `Editable` and `EditableOptions` {#editable}

Enables inline status switching via a `Popover` select control, inheriting static choices from the matching `Select` or `Radio` field in `Resource.Form`. Use `.EditableOptions(..)` to restrict inline edits to a non-empty subset of those choices.

```go check="NewBadgeColumn,Option,Editable,EditableOptions,Choice,ColorWarning,ColorInfo,ColorSuccess"
tinoleaf.NewBadgeColumn(&o.Status).
	Option("new", "Pending", schema.ColorWarning).
	Option("ship", "Shipping", schema.ColorInfo).
	Option("paid", "Paid", schema.ColorSuccess).
	Editable()

tinoleaf.NewBadgeColumn(&o.Status).
	Option("new", "Pending", schema.ColorWarning).
	Option("ship", "Shipping", schema.ColorInfo).
	EditableOptions(
		schema.Choice{Value: "new", Label: "Pending"},
		schema.Choice{Value: "ship", Label: "Shipping"},
	)
```

### `Plain` {#plain}

Shows the label as plain text, without the badge and its color. Use it for kinds, groups, and cycles, which are not a status. Filters, inline editing, and CSV exports work as with a badge. `BadgeEntry` has the same option.

```go check="NewBadgeColumn,Option,Plain,ColorNeutral"
tinoleaf.NewBadgeColumn(&p.Unit).
	Option("box", "Box", schema.ColorNeutral).
	Option("piece", "Piece", schema.ColorNeutral).
	Plain()
```

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/orders?filter[status]=new").
	AssertOK()
```

:::cards
- tables/inline-editing | Inline cell editing | Switch status badges inline with per-row policy gating.
- tables/select-filter | SelectFilter | Pair with `NewSelectFilter(&o.Status).Chips()` for one-click status filtering.
- reference/icons-and-colors | Icons, colors and layout tokens | Reference all five `schema.Color` constants.
:::
