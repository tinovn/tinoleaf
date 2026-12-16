---
title: TernaryFilter
navTitle: TernaryFilter
groupTitle: Filters
description: Three-state boolean filter (All, True, False) for BoolValue columns in Rust with customizable true and false labels.
order: 50.8
---

`TernaryFilter` binds to any `BoolValue` column (`bool` or `Option<bool>`), switching between unfiltered (empty), `"true"`, and `"false"` (any other non-empty query string is rejected with `422`).

:::showcase filter-ternary

## Usage {#usage}

```rust check="TernaryFilter,make,label,true_label,false_label"
TernaryFilter::make(Product::is_visible)
    .label("Storefront")
    .true_label("Visible")
    .false_label("Hidden")
```

## Options {#options}

### `make` {#make}

Creates a three-state filter bound to a `bool` or `Option<bool>` column.

```rust check="TernaryFilter,make"
TernaryFilter::make(Product::is_visible)
```

### `label` {#label}

Sets the filter label inside `FilterBar`.

```rust check="TernaryFilter,make,label"
TernaryFilter::make(Product::is_visible).label("Storefront")
```

### `true_label` and `false_label` {#custom-labels}

Overrides the default `"Yes"` / `"No"` choice labels with domain-specific copy.

```rust check="TernaryFilter,make,true_label,false_label"
TernaryFilter::make(Product::is_visible)
    .true_label("Visible")
    .false_label("Hidden")
```

### `default` {#default}

Sets the initial boolean filter (`true` or `false`) applied by the renderer via URL when `filter[<name>]` is absent. The server **never** auto-applies defaults; an empty `?filter[<name>]=` parameter is ignored as unfiltered (`200` on both `_rows` and `_export`).

{{snippet:stock-filter-default}}

## Testing {#testing}

```rust check="get,acting_as,assert_ok,assert_status"
app.get("/admin/_rows/products?filter[is_visible]=false")
    .acting_as(&admin)
    .await
    .assert_ok();

app.get("/admin/_rows/products?filter[is_visible]=")
    .acting_as(&admin)
    .await
    .assert_ok();

app.get("/admin/_rows/products?filter[is_visible]=invalid")
    .acting_as(&admin)
    .await
    .assert_status(422);
```

:::cards
- tables/select-filter | SelectFilter | Dropdown, chip, and `belongs_to` relationship filter.
- tables/toggle-column | ToggleColumn | Centered read-only switch column in list tables.
:::
