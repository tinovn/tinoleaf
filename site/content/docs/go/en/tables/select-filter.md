---
title: SelectFilter
navTitle: SelectFilter
groupTitle: Filters
description: Dropdown, pill chip strip, or remote relationship filter for Go list tables with strict query-parameter whitelisting.
order: 50.7
---

`tinoleaf.NewSelectFilter` filters table rows via `?filter[<column>]=<value>`. You can chain static `.Option(value, label)` calls (rendered as a dropdown or as a one-click `.Chips()` strip) or load choices dynamically via `.Relationship(..)` through `_options`.

:::showcase filter-select

## Usage {#usage}

```go check="NewTable,NewSelectFilter,Filter,Label,Option,Chips,Relationship,Searchable"
tinoleaf.NewTable().
	Filter(
		tinoleaf.NewSelectFilter(&o.Status).
			Label("Status").
			Option("new", "Pending").
			Option("ship", "Shipping").
			Option("paid", "Paid").
			Chips(),
	).
	Filter(
		tinoleaf.NewSelectFilter(&p.CategoryID).
			Label("Category").
			Relationship(func(c *models.Category) *string { return &c.Name }).
			Searchable(),
	)
```

## Options {#options}

### `NewSelectFilter` {#new-select-filter}

Creates a filter bound to a field pointer on the model prototype. Undeclared filter names on `_rows` are rejected with `422`.

```go check="NewSelectFilter"
tinoleaf.NewSelectFilter(&p.CategoryID)
```

### `Label` {#label}

Sets the filter control label and active filter pill prefix.

```go check="NewSelectFilter,Label"
tinoleaf.NewSelectFilter(&p.CategoryID).Label("Category")
```

### `Option` {#option}

Appends one static `(value, label)` choice directly to `_schema`.

```go check="NewSelectFilter,Option"
tinoleaf.NewSelectFilter(&o.Status).Option("new", "Pending").Option("paid", "Paid")
```

### `Chips` {#chips}

Renders the first static select filter as a horizontal pill-chip bar inside `FilterBar`.

```go check="NewSelectFilter,Option,Chips"
tinoleaf.NewSelectFilter(&o.Status).
	Option("new", "Pending").
	Option("paid", "Paid").
	Chips()
```

### `Relationship` and `Searchable` {#relationship}

Loads up to 50 choices from `GET {path}/_options/{resource}/{field}` scoped by the target resource's `Query` and `CanViewAny`, with optional `.Searchable()` query filtering.

```go check="NewSelectFilter,Relationship,Searchable"
tinoleaf.NewSelectFilter(&p.CategoryID).
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable()
```

### `Default` {#default}

Sets the initial value applied by the renderer when the list URL omits `filter[<name>]`. When static `.Option(..)` choices are declared, `tinoleaf.New` stops boot if `Default` is not among them.

```go check="NewSelectFilter,Option,Default"
tinoleaf.NewSelectFilter(&o.Status).
	Option("new", "Pending").
	Option("paid", "Paid").
	Default("new")
```

The server **never** auto-applies `Default` on `_rows` or `_export`; the renderer reflects defaults in the URL. Clearing a filter sends an empty `?filter[<name>]=`, which the server treats as unfiltered (`200` on both `_rows` and `_export`).

## Testing {#testing}

```go check="ActingAs,Get,AssertOK,AssertStatus"
admin := client.ActingAs(adminUser)
admin.Get("/admin/_rows/products?filter[category_id]=1").AssertOK()
admin.Get("/admin/_rows/products?filter[category_id]=").AssertOK()
admin.Get("/admin/_rows/products?filter[undeclared]=1").AssertStatus(422)
```

:::cards
- tables/ternary-filter | TernaryFilter | Three-state All / True / False filter for boolean fields.
- forms/select | Select | Static dropdown and remote relationship `Combobox` for Go forms.
:::
