---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Columns
description: Centered boolean switch column, read-only unless editable, for BoolValue fields in Go with explicit Yes/No accessibility labels.
order: 50.5
---

`tinoleaf.NewToggleColumn` accepts a `BoolValue` field pointer (`bool` or `*bool`) and renders a centered read-only `Switch` carrying an explicit accessible label (`"<Label>: Yes"` or `"<Label>: No"`). With `.Editable()`, users press the switch in the table.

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

Hides the column below `schema.BreakpointMd` (`768 px`), `schema.BreakpointLg` (`1024 px`), or `schema.BreakpointXl` (`1280 px`).

```go check="NewToggleColumn,HideBelow,BreakpointMd"
tinoleaf.NewToggleColumn(&p.IsVisible).HideBelow(schema.BreakpointMd)
```

### `Editable` {#editable}

Lets the user press the switch in the table. The value is saved at once through the same `_cell` request and the same checks as [inline editing](tables/inline-editing), with no dialog.

```go check="NewToggleColumn,Editable"
tinoleaf.NewToggleColumn(&p.IsVisible).Editable()
```

- The form needs a `Toggle` field of the same name; another kind of field stops the app at startup.
- While the value is being saved, the switch is locked. When the server refuses, it goes back and a message says why.
- Rows the user may not update, and rows where `DisabledWhen` or `VisibleWhen` of the form locks the field, keep the read-only switch.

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
