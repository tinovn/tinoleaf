---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Columns
description: Centered boolean switch column, read-only unless editable, for BoolValue columns in Rust with explicit Yes/No accessibility labels.
order: 50.5
---

`ToggleColumn` binds to any `BoolValue` column (`bool` or `Option<bool>`) and renders a centered read-only `Switch` carrying an explicit accessible label (`"<Label>: Yes"` or `"<Label>: No"`). With `.editable()`, users press the switch in the table.

:::showcase column-toggle

## Usage {#usage}

```rust check="ToggleColumn,make,label,sortable"
ToggleColumn::make(Product::is_visible)
    .label("Visible")
    .sortable()
```

## Options {#options}

### `make` {#make}

Creates a read-only toggle column bound to a `bool` or `Option<bool>` column.

```rust check="ToggleColumn,make"
ToggleColumn::make(Product::is_visible)
```

### `label` {#label}

Sets the column header and accessible switch prefix.

```rust check="ToggleColumn,make,label"
ToggleColumn::make(Product::is_visible).label("Visible")
```

### `sortable` {#sortable}

Whitelists the boolean column for `?sort=<col>&dir=asc|desc`.

```rust check="ToggleColumn,make,sortable"
ToggleColumn::make(Product::is_visible).sortable()
```

### `hide_below` {#hide-below}

Hides the column below `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`), or `Breakpoint::Xl` (`1280 px`).

```rust check="ToggleColumn,Breakpoint,make,hide_below"
ToggleColumn::make(Product::is_visible).hide_below(Breakpoint::Md)
```

### `editable` {#editable}

Lets the user press the switch in the table. The value is saved at once through the same `_cell` request and the same checks as [inline editing](tables/inline-editing), with no dialog.

```rust check="ToggleColumn,make,editable"
ToggleColumn::make(Product::is_visible).editable()
```

- The form needs a `Toggle` field of the same name; another kind of field stops the app at startup.
- While the value is being saved, the switch is locked. When the server refuses, it goes back and a message says why.
- Rows the user may not update, and rows where `disabled_when` or `visible_when` of the form locks the field, keep the read-only switch.

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
app.get("/admin/_rows/products?filter[is_visible]=true")
    .acting_as(&admin)
    .await
    .assert_ok();
```

:::cards
- forms/toggle | Toggle | Interactive boolean switch for create and edit forms.
- tables/ternary-filter | TernaryFilter | Three-state boolean filter for list tables.
:::
