---
title: SelectFilter
navTitle: SelectFilter
groupTitle: Filters
description: Dropdown, pill chip strip, or remote relationship filter for Rust list tables with strict query-parameter whitelisting.
order: 50.7
---

`SelectFilter` filters table rows via `?filter[<column>]=<value>`. You can provide static `.options(..)` (rendered as a dropdown or as a one-click `.chips()` strip) or load choices dynamically via `.relationship(Target::title)` through `_options`.

:::showcase filter-select

## Usage {#usage}

```rust check="Table,SelectFilter,make,label,options,chips,relationship,searchable,filter"
Table::new()
    .filter(
        SelectFilter::make(Order::status)
            .label("Status")
            .options([
                ("new", "Pending"),
                ("ship", "Shipping"),
                ("paid", "Paid"),
            ])
            .chips(),
    )
    .filter(
        SelectFilter::make(Product::category_id)
            .label("Category")
            .relationship(Category::name)
            .searchable(),
    )
```

## Options {#options}

### `make` {#make}

Creates a filter bound to a typed column of model `M`. Undeclared filter names on `_rows` are rejected with `422`.

```rust check="SelectFilter,make"
SelectFilter::make(Product::category_id)
```

### `label` {#label}

Sets the filter control label and active filter pill prefix.

```rust check="SelectFilter,make,label"
SelectFilter::make(Product::category_id).label("Category")
```

### `options` {#options}

Embeds static `(value, label)` pairs directly in `_schema`.

```rust check="SelectFilter,make,options"
SelectFilter::make(Order::status).options([("new", "Pending"), ("paid", "Paid")])
```

### `chips` {#chips}

Renders the first static select filter as a horizontal pill-chip bar inside `FilterBar` instead of a dropdown.

```rust check="SelectFilter,make,options,chips"
SelectFilter::make(Order::status)
    .options([("new", "Pending"), ("paid", "Paid")])
    .chips()
```

### `relationship` and `searchable` {#relationship}

Loads up to 50 choices from `GET {path}/_options/{resource}/{field}` scoped by `TargetResource::query(user)` and `can_view_any`, with optional `.searchable()` query filtering.

```rust check="SelectFilter,make,relationship,searchable"
SelectFilter::make(Product::category_id)
    .relationship(Category::name)
    .searchable()
```

### `default` {#default}

Sets the initial value applied by the renderer when the list URL omits `filter[<name>]`. When static `.options(..)` are declared, `Panel::check` stops boot if `default` is not among them.

```rust check="SelectFilter,make,options,default"
SelectFilter::make(Order::status)
    .options([("new", "Pending"), ("paid", "Paid")])
    .default("new")
```

The server **never** auto-applies `default` on `_rows` or `_export`; the renderer reflects defaults in the URL. Clearing a filter sends an empty `?filter[<name>]=`, which the server treats as unfiltered (`200` on both `_rows` and `_export`).

## Testing {#testing}

```rust check="get,acting_as,assert_ok,assert_status"
app.get("/admin/_rows/products?filter[category_id]=1")
    .acting_as(&admin)
    .await
    .assert_ok();

app.get("/admin/_rows/products?filter[category_id]=")
    .acting_as(&admin)
    .await
    .assert_ok();

app.get("/admin/_rows/products?filter[undeclared]=1")
    .acting_as(&admin)
    .await
    .assert_status(422);
```

:::cards
- tables/ternary-filter | TernaryFilter | Three-state All / True / False filter for boolean columns.
- forms/select | Select | Static dropdown and remote relationship `Combobox` for forms.
:::
