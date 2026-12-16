---
title: TernaryFilter
navTitle: TernaryFilter
groupTitle: Filters
description: Three-state boolean filter (All, True, False) for BoolValue fields in Go with customizable TrueLabel and FalseLabel copy.
order: 50.8
---

`tinoleaf.NewTernaryFilter` accepts a `BoolValue` field pointer (`bool` or `*bool`), switching between unfiltered (empty), `"true"`, and `"false"` (any other non-empty query string is rejected with `422`).

:::showcase filter-ternary

## Usage {#usage}

```go check="NewTernaryFilter,Label,TrueLabel,FalseLabel"
tinoleaf.NewTernaryFilter(&p.IsVisible).
	Label("Storefront").
	TrueLabel("Visible").
	FalseLabel("Hidden")
```

## Options {#options}

### `NewTernaryFilter` {#new-ternary-filter}

Creates a three-state filter bound to a `bool` or `*bool` field pointer.

```go check="NewTernaryFilter"
tinoleaf.NewTernaryFilter(&p.IsVisible)
```

### `Label` {#label}

Sets the filter label inside `FilterBar`.

```go check="NewTernaryFilter,Label"
tinoleaf.NewTernaryFilter(&p.IsVisible).Label("Storefront")
```

### `TrueLabel` and `FalseLabel` {#custom-labels}

Overrides the default `"Yes"` / `"No"` choice labels with domain-specific copy.

```go check="NewTernaryFilter,TrueLabel,FalseLabel"
tinoleaf.NewTernaryFilter(&p.IsVisible).
	TrueLabel("Visible").
	FalseLabel("Hidden")
```

### `Default` {#default}

Sets the initial boolean filter (`true` or `false`) applied by the renderer via URL when `filter[<name>]` is absent. The server **never** auto-applies defaults; an empty `?filter[<name>]=` parameter is ignored as unfiltered (`200` on both `_rows` and `_export`).

{{go-snippet:stock-filter-default}}

## Testing {#testing}

```go check="ActingAs,Get,AssertOK,AssertStatus"
admin := client.ActingAs(adminUser)
admin.Get("/admin/_rows/products?filter[is_visible]=false").AssertOK()
admin.Get("/admin/_rows/products?filter[is_visible]=").AssertOK()
admin.Get("/admin/_rows/products?filter[is_visible]=invalid").AssertStatus(422)
```

:::cards
- tables/select-filter | SelectFilter | Dropdown, chip, and `belongs_to` relationship filter.
- tables/toggle-column | ToggleColumn | Centered read-only switch column in Go list tables.
:::
