---
title: TextColumn
navTitle: TextColumn
groupTitle: Columns
description: Versatile text column in Go supporting accent-insensitive search, sorting, secondary Description lines, monospace formatting, copy buttons, and relationship titles.
order: 50.1
---

`tinoleaf.NewTextColumn` projects any model field as plain escaped text while supporting secondary `.Description(&p.Other)` subtitles, `.Mono()` typography, `.Copyable()` clipboard buttons, and scoped `.Relationship(..)` title resolution.

:::showcase column-text

## Usage {#usage}

```go check="NewTable,NewTextColumn,Column,Label,Searchable,Sortable,Mono,Copyable,Relationship,HideBelow,BreakpointMd"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Product").Searchable().Sortable()).
	Column(
		tinoleaf.NewTextColumn(&p.SKU).
			Label("SKU").
			Mono().
			Copyable().
			Searchable().
			Sortable().
			HideBelow(schema.BreakpointMd),
	).
	Column(
		tinoleaf.NewTextColumn(&p.CategoryID).
			Label("Category").
			Relationship(func(c *models.Category) *string { return &c.Name }).
			HideBelow(schema.BreakpointMd),
	)
```

## Options {#options}

### `NewTextColumn` {#new-text-column}

Creates a text column bound to a field pointer on the model prototype `p`.

```go check="NewTextColumn"
tinoleaf.NewTextColumn(&p.Name)
```

### `Label` {#label}

Sets the table column header and mobile card label.

```go check="NewTextColumn,Label"
tinoleaf.NewTextColumn(&p.Name).Label("Product")
```

### `Searchable` {#searchable}

Includes the column in `?q=` table search (accent-insensitive Vietnamese folding on SQLite via `go/sqlitefold`, PostgreSQL, and MySQL / MariaDB). Not permitted on `.Relationship(..)` columns.

```go check="NewTextColumn,Searchable"
tinoleaf.NewTextColumn(&p.Name).Searchable()
```

### `Sortable` {#sortable}

Whitelists the column for `?sort=<col>&dir=asc|desc` with primary-key tie-breaking. Not permitted on `.Relationship(..)` columns.

```go check="NewTextColumn,Sortable"
tinoleaf.NewTextColumn(&p.Name).Sortable()
```

### `Description` {#description}

Projects a second field on the same model and renders it as a muted second line inside the cell.

```go check="NewTextColumn,Description"
tinoleaf.NewTextColumn(&c.Name).Description(&c.Email)
```

### `Mono` {#mono}

Formats cell text in `JetBrains Mono`.

```go check="NewTextColumn,Mono"
tinoleaf.NewTextColumn(&p.SKU).Mono()
```

### `Copyable` {#copyable}

Renders a one-click copy button beside the cell value.

```go check="NewTextColumn,Copyable"
tinoleaf.NewTextColumn(&p.SKU).Copyable()
```

### `Relationship` {#relationship}

Resolves a foreign-key field to the target model's title field via a Go 1.27 generic method, scoped through the target resource's `Query` and `CanViewAny`.

```go check="NewTextColumn,Relationship"
tinoleaf.NewTextColumn(&p.CategoryID).Relationship(func(c *models.Category) *string { return &c.Name })
```

### `HideBelow` {#hide-below}

Hides the column below `schema.BreakpointMd` (`768 px`) or `schema.BreakpointLg` (`1024 px`).

```go check="NewTextColumn,HideBelow,BreakpointMd"
tinoleaf.NewTextColumn(&p.SKU).HideBelow(schema.BreakpointMd)
```

### `Limit` {#limit}

Truncates the rendered cell text to `n` characters (`1..=500`, enforced at boot by `tinoleaf.New`) with the full text available on hover or focus. The server always sends the full untruncated text in `_rows`, `TableWidget`, and CSV exports.

{{go-snippet:order-note-limit}}

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?q=banh&sort=name&dir=asc").
	AssertOK()
```

:::cards
- forms/text-input | TextInput | Single-line text input for Go forms.
- tables/sqlitefold | SQLite accent folding | How `go/sqlitefold` powers accent-insensitive search.
:::
