---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Columns
description: Centered read-only boolean switch column for BoolValue fields in Go with explicit Yes/No accessibility labels.
order: 50.5
---

`tinoleaf.NewToggleColumn` accepts a `BoolValue` field pointer (`bool` or `*bool`) and renders a centered read-only `Switch` carrying an explicit accessible label (`"<Label>: Yes"` or `"<Label>: No"`).

:::showcase column-toggle

## Usage {#usage}

```go check="NewToggleColumn,Label,Sortable"
tinoleaf.NewToggleColumn(&p.IsVisible).
	Label("Visible").
	Sortable()
```

## Options {#options}

### `NewToggleColumn` {#new-toggle-column}

Creates a read-only toggle column bound to a `bool` or `*bool` field pointer.

```go check="NewToggleColumn"
tinoleaf.NewToggleColumn(&p.IsVisible)
```

### `Label` {#label}

Sets the column header and accessible switch prefix.

```go check="NewToggleColumn,Label"
tinoleaf.NewToggleColumn(&p.IsVisible).Label("Visible")
```

### `Sortable` {#sortable}

Whitelists the boolean field for `?sort=<col>&dir=asc|desc`.

```go check="NewToggleColumn,Sortable"
tinoleaf.NewToggleColumn(&p.IsVisible).Sortable()
```

### `HideBelow` {#hide-below}

Hides the column below `schema.BreakpointMd` (`768 px`) or `schema.BreakpointLg` (`1024 px`).

```go check="NewToggleColumn,HideBelow,BreakpointMd"
tinoleaf.NewToggleColumn(&p.IsVisible).HideBelow(schema.BreakpointMd)
```

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?filter[is_visible]=true").
	AssertOK()
```

:::cards
- forms/toggle | Toggle | Interactive boolean switch for Go forms.
- tables/ternary-filter | TernaryFilter | Three-state boolean filter for Go list tables.
:::
