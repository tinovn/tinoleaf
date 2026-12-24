---
title: MoneyColumn
navTitle: MoneyColumn
groupTitle: Columns
description: Integer minor-unit currency column for IntegerValue columns in Rust, defaulting to VND (390.000 đ / ₫390,000) with full ISO 4217 support.
order: 50.3
---

`MoneyColumn` accepts only `IntegerValue` columns so displayed currency amounts remain exact integers in the smallest unit. With the default `VND` currency, `390_000` formats as `390.000 đ` in Vietnamese and `₫390,000` in English.

:::showcase column-money

## Usage {#usage}

```rust check="MoneyColumn,make,label,sortable,currency,decimals"
let price = MoneyColumn::make(Product::price).label("Price").sortable();

let export = MoneyColumn::make(Order::total)
    .label("Export")
    .currency("USD")
    .decimals(2)
    .sortable();
```

## Options {#options}

### `make` {#make}

Creates a money column bound to an integer model column (defaults to `currency("VND")`, `decimals(0)`).

```rust check="MoneyColumn,make"
MoneyColumn::make(Product::price)
```

### `currency` {#currency}

Sets the 3-letter uppercase ISO 4217 currency code (`"VND"`, `"USD"`, `"EUR"`).

```rust check="MoneyColumn,make,currency"
MoneyColumn::make(Order::total).currency("USD")
```

### `decimals` {#decimals}

Sets how many fractional digits the integer minor unit represents (`2` for USD cents so `1599` renders as `$15.99` / `15,99 US$`).

```rust check="MoneyColumn,make,currency,decimals"
MoneyColumn::make(Order::total).currency("USD").decimals(2)
```

### `label`, `sortable`, `hide_below` {#common}

Sets the column header, enables integer sorting, and hides the column below `Breakpoint::Md`, `Breakpoint::Lg`, or `Breakpoint::Xl`.

```rust check="MoneyColumn,Breakpoint,make,label,sortable,hide_below"
MoneyColumn::make(Product::price)
    .label("Price")
    .sortable()
    .hide_below(Breakpoint::Md)
```

### `editable` {#editable}

Enables inline currency editing via a controlled `Popover`, inheriting `required`, `min`, `max`, and `disabled_when` / `visible_when` from the matching `MoneyInput` in `Resource::form()` and validating via `Resource::UpdateInput`.

```rust check="MoneyColumn,make,label,sortable,editable"
MoneyColumn::make(Product::price)
    .label("Price")
    .sortable()
    .editable()
```

### `sum`, `avg`, `min`, `max`, `summarize` {#summaries}

Enables the Excel-style selection summary bar in the table footer (server-computed across the filtered query when unselected, switching instantly in the browser to ticked rows).

```rust check="MoneyColumn,SummaryKind,make,label,sum,avg,min,max,summarize"
MoneyColumn::make(Order::total)
    .label("Total")
    .sum()
    .avg();

MoneyColumn::make(Product::price)
    .label("Price")
    .summarize([SummaryKind::Avg, SummaryKind::Min, SummaryKind::Max]);
```

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
let rows = app.get("/admin/_rows/products?sort=price&dir=asc").acting_as(&admin).await;
rows.assert_ok();
```

:::cards
- tables/summaries | Selection summary bar | Reconcile Sum and Average across filtered queries or ticked rows in the table footer.
- tables/inline-editing | Inline cell editing | Controlled `Popover` price edits with inline `422` validation.
- forms/money-input | MoneyInput | IME-safe integer currency input for forms.
- core-concepts/localization-and-money | Localization, VND and time zones | Minor-unit integer money rules across `schema/v1`.
:::
