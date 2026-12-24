---
title: NumberColumn
navTitle: NumberColumn
groupTitle: Columns
description: Right-aligned tabular numeric column for NumberValue columns in Rust with locale grouping, fixed decimals, and non-breaking unit suffixes.
order: 50.2
---

`NumberColumn` binds to any `NumberValue` column, right-aligns cells with `tabular-nums`, formats thousand/decimal separators in the panel language (`1.204` in Vietnamese, `1,204` in English), and appends optional units after a non-breaking space (`32 pcs`).

:::showcase column-number

## Usage {#usage}

```rust check="NumberColumn,Breakpoint,make,label,suffix,decimals,sortable,hide_below"
let stock = NumberColumn::make(Product::stock)
    .label("Stock")
    .suffix("pcs")
    .sortable();

let items = NumberColumn::make(Order::items_count)
    .label("Items")
    .decimals(0)
    .suffix("items")
    .hide_below(Breakpoint::Md);
```

## Options {#options}

### `make` {#make}

Creates a numeric column bound to a `NumberValue` model column.

```rust check="NumberColumn,make"
NumberColumn::make(Product::stock)
```

### `decimals` {#decimals}

Sets the exact number of fractional digits rendered.

```rust check="NumberColumn,make,decimals"
NumberColumn::make(Product::stock).decimals(2)
```

### `suffix` {#suffix}

Appends a unit label (`"pcs"`, `"kg"`, `"%"`) separated by `\u00a0`.

```rust check="NumberColumn,make,suffix"
NumberColumn::make(Product::stock).suffix("pcs")
```

### `label`, `sortable`, `hide_below` {#common}

Sets the column header, enables numeric sorting, and hides the column below `Breakpoint::Md`, `Breakpoint::Lg`, or `Breakpoint::Xl`.

```rust check="NumberColumn,Breakpoint,make,label,sortable,hide_below"
NumberColumn::make(Product::stock)
    .label("Stock")
    .sortable()
    .hide_below(Breakpoint::Lg)
```

### `editable` {#editable}

Enables inline numeric editing via a controlled `Popover`, inheriting `required`, `min`, `max`, `step`, and `disabled_when` / `visible_when` from the matching `NumberInput` in `Resource::form()` and validating via `Resource::UpdateInput`.

```rust check="NumberColumn,make,label,suffix,sortable,editable"
NumberColumn::make(Product::stock)
    .label("Stock")
    .suffix("pcs")
    .sortable()
    .editable()
```

### `sum`, `avg`, `min`, `max`, `summarize` {#summaries}

Renders numeric column aggregates in the table footer and switches instantly to ticked rows.

```rust check="NumberColumn,SummaryKind,make,label,suffix,sum,avg,summarize"
NumberColumn::make(Product::stock)
    .label("Stock")
    .suffix("pcs")
    .sum()
    .avg();

NumberColumn::make(Order::items_count)
    .label("Items")
    .summarize([SummaryKind::Sum, SummaryKind::Max]);
```

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
app.get("/admin/_rows/products?sort=stock&dir=desc")
    .acting_as(&admin)
    .await
    .assert_ok();
```

:::cards
- tables/summaries | Selection summary bar | Filtered server aggregates and zero-latency row selection tallies.
- tables/inline-editing | Inline cell editing | Controlled `Popover` numeric edits and `PATCH /_cell` authorization.
- forms/number-input | NumberInput | Numeric form input with bounds, steps, and suffixes.
- tables/money-column | MoneyColumn | Minor-unit integer money column defaulting to VND.
:::
