---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Columns
description: Centered read-only boolean switch column for BoolValue columns in Rust with explicit Yes/No accessibility labels.
order: 50.5
---

`ToggleColumn` binds to any `BoolValue` column (`bool` or `Option<bool>`) and renders a centered read-only `Switch` carrying an explicit accessible label (`"<Label>: Yes"` or `"<Label>: No"`). Rows are mutated through the edit form so every write passes full `UpdateInput` validation and policies.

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

Hides the column below `Breakpoint::Md` (`768 px`) or `Breakpoint::Lg` (`1024 px`).

```rust check="ToggleColumn,Breakpoint,make,hide_below"
ToggleColumn::make(Product::is_visible).hide_below(Breakpoint::Md)
```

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
