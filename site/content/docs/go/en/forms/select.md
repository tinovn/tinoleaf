---
title: Select
navTitle: Select
groupTitle: Fields
description: Static dropdown or remote belongs_to Combobox in Go using Go 1.27 generic Relationship methods and target resource row scoping.
order: 40.3
---

`tinoleaf.NewSelect` operates in two modes: with chained `.Option(value, label)` calls, the renderer draws a `SelectInput` dropdown; with `.Relationship(func(c *models.Category) *string { return &c.Name })`, the renderer draws a searchable `Combobox` backed by `GET {path}/_options/{resource}/{field}` (up to 50 choices scoped through the target resource's `Query` and `CanViewAny`).

:::showcase field-select

## Usage {#usage}

```go check="NewSelect,Label,Option,Default,Required,Relationship,Searchable"
status := tinoleaf.NewSelect(&o.Status).
	Label("Status").
	Option("new", "Pending").
	Option("ship", "Shipping").
	Option("paid", "Paid").
	Option("cancel", "Cancelled").
	Default("new").
	Required()

category := tinoleaf.NewSelect(&p.CategoryID).
	Label("Category").
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable().
	Required()
```

## Options {#options}

### `NewSelect` {#new-select}

Creates a select field bound to a status field or foreign-key field pointer.

```go check="NewSelect"
tinoleaf.NewSelect(&p.CategoryID)
```

### `Option` {#option}

Appends one static `(value, label)` pair directly to `_schema`.

```go check="NewSelect,Option"
tinoleaf.NewSelect(&o.Status).Option("new", "Pending").Option("paid", "Paid")
```

### `Relationship` {#relationship}

Binds a foreign key to the target model's title field via a Go 1.27 generic method. Boot validation requires the target model's resource to be registered in the same panel, and writes reject out-of-scope foreign keys with `422`.

```go check="NewSelect,Relationship"
tinoleaf.NewSelect(&p.CategoryID).Relationship(func(c *models.Category) *string { return &c.Name })
```

### `Searchable` {#searchable}

Enables remote query filtering (`?q=`) on relationship `Combobox` controls.

```go check="NewSelect,Relationship,Searchable"
tinoleaf.NewSelect(&p.CategoryID).
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable()
```

### `Default` {#default}

Pre-selects a string option value on `{path}/{slug}/create`.

```go check="NewSelect,Default"
tinoleaf.NewSelect(&o.Status).Default("new")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Supports every shared Tinoleaf Go form field modifier.

```go check="NewSelect,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewSelect(&p.CategoryID).
	Label("Product category").
	Placeholder("Choose a category").
	Hint("Shows only categories visible to your account.").
	Required().
	ColumnSpanFull()
```

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_options/products/category_id?q=banh").
	AssertOK()
```

:::cards
- tables/select-filter | SelectFilter | Dropdown, chip strip, and relationship filter for Go list tables.
- resources/scoping | Row scoping | How foreign-key writes are checked against the target resource's `Query`.
:::
