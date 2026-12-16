---
title: TextColumn
navTitle: TextColumn
groupTitle: Columns
description: Versatile text column in Rust supporting accent-insensitive search, sorting, secondary description lines, monospace formatting, copy buttons, and relationship titles.
order: 50.1
---

`TextColumn` projects any model column as plain escaped text while supporting secondary `.description(..)` subtitles, `.mono()` typography, `.copyable()` clipboard buttons, and scoped `.relationship(..)` title resolution.

:::showcase column-text

## Usage {#usage}

```rust check="Table,TextColumn,Breakpoint,make,label,searchable,sortable,mono,copyable,relationship,hide_below"
Table::new()
    .column(TextColumn::make(Product::name).label("Product").searchable().sortable())
    .column(
        TextColumn::make(Product::sku)
            .label("SKU")
            .mono()
            .copyable()
            .searchable()
            .sortable()
            .hide_below(Breakpoint::Md),
    )
    .column(
        TextColumn::make(Product::category_id)
            .label("Category")
            .relationship(Category::name)
            .hide_below(Breakpoint::Md),
    )
```

## Options {#options}

### `make` {#make}

Creates a text column bound to a typed column of model `M`.

```rust check="TextColumn,make"
TextColumn::make(Product::name)
```

### `label` {#label}

Sets the table column header and mobile card label.

```rust check="TextColumn,make,label"
TextColumn::make(Product::name).label("Product")
```

### `searchable` {#searchable}

Includes the column in `?q=` table search (accent-insensitive Vietnamese folding across SQLite, PostgreSQL, and MySQL / MariaDB). Not permitted on `.relationship(..)` columns.

```rust check="TextColumn,make,searchable"
TextColumn::make(Product::name).searchable()
```

### `sortable` {#sortable}

Whitelists the column for `?sort=<col>&dir=asc|desc` with primary-key tie-breaking. Not permitted on `.relationship(..)` columns.

```rust check="TextColumn,make,sortable"
TextColumn::make(Product::name).sortable()
```

### `description` {#description}

Projects a second column on the same model and renders it as a muted second line inside the cell.

```rust check="TextColumn,make,description"
TextColumn::make(Customer::name).description(Customer::email)
```

### `mono` {#mono}

Formats cell text in `JetBrains Mono`.

```rust check="TextColumn,make,mono"
TextColumn::make(Product::sku).mono()
```

### `copyable` {#copyable}

Renders a one-click copy button beside the cell value.

```rust check="TextColumn,make,copyable"
TextColumn::make(Product::sku).copyable()
```

### `relationship` {#relationship}

Resolves a foreign-key column to the target model's title column through `TargetResource::query(user)` and `can_view_any` (emitting an empty cell if denied).

```rust check="TextColumn,make,relationship"
TextColumn::make(Product::category_id).relationship(Category::name)
```

### `hide_below` {#hide-below}

Hides the column below `Breakpoint::Md` (`768 px`) or `Breakpoint::Lg` (`1024 px`).

```rust check="TextColumn,Breakpoint,make,hide_below"
TextColumn::make(Product::sku).hide_below(Breakpoint::Md)
```

### `limit` {#limit}

Truncates the rendered cell text to `n` characters (`1..=500`, enforced at boot by `Panel::check`) with the full text available on hover or focus. The server always sends the full untruncated text in `_rows`, `TableWidget`, and CSV exports.

{{snippet:order-note-limit}}

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
let rows = app.get("/admin/_rows/products?q=banh&sort=name&dir=asc").acting_as(&admin).await;
rows.assert_ok();
```

:::cards
- forms/text-input | TextInput | Single-line text input for create and edit forms.
- tables/search-and-filters | Search and filters | Accent-insensitive Vietnamese search and `sort` whitelisting.
:::
