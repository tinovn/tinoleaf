---
title: NumberInput
navTitle: NumberInput
groupTitle: Fields
description: Locale-aware integer and decimal input for NumberValue columns in Rust, supporting min/max bounds, steps, unit suffixes, and defaults.
order: 40.5
---

`NumberInput` binds to any `NumberValue` column (`i8`..`i64`, `u8`..`u64`, `f32`, `f64`, and `Option` variants). The renderer formats group and decimal separators according to the panel language (`1.500,5` in Vietnamese, `1,500.5` in English), blocks `-` when `.min(0)` is non-negative, and submits a numeric JSON value.

:::showcase field-number

## Usage {#usage}

```rust check="NumberInput,make,label,min,max,step,suffix,default"
NumberInput::make(Product::stock)
    .label("Stock")
    .min(0)
    .max(10_000)
    .step(1)
    .suffix("pcs")
    .default(0)
```

## Options {#options}

### `make` {#make}

Creates a numeric input bound to an integer or floating-point model column.

```rust check="NumberInput,make"
NumberInput::make(Product::stock)
```

### `min`, `max` {#bounds}

Sets lower and upper numeric bounds (`NumberLiteral`). When `min >= 0`, negative signs are blocked automatically in the browser.

```rust check="NumberInput,make,min,max"
NumberInput::make(Product::stock).min(0).max(10_000)
```

### `step` {#step}

Sets the numeric step granularity (`1` for whole quantities, `0.5` for fractional weights).

```rust check="NumberInput,make,step"
NumberInput::make(Product::stock).step(1)
```

### `suffix` {#suffix}

Renders a unit label (`"pcs"`, `"kg"`, `"%"`) inside the trailing edge of the input.

```rust check="NumberInput,make,suffix"
NumberInput::make(Product::stock).suffix("pcs")
```

### `default` {#default}

Pre-fills a default numeric value on `{path}/{slug}/create`.

```rust check="NumberInput,make,default"
NumberInput::make(Product::stock).default(0)
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Supports every shared Tinoleaf form field modifier.

```rust check="NumberInput,make,label,required,disabled,hint,placeholder,column_span_full"
NumberInput::make(Product::stock)
    .label("Available stock")
    .hint("Below 10 triggers the low-stock KPI on the dashboard.")
    .required()
```

## Testing {#testing}

```rust check="post,acting_as,json,assert_status"
let negative = app
    .post("/admin/_records/products")
    .acting_as(&admin)
    .json(serde_json::json!({ "name": "Cake", "sku": "BK-0999", "price": 50_000, "stock": -1, "category_id": 1 }))
    .await;
negative.assert_status(422);
```

:::cards
- forms/money-input | MoneyInput | Minor-unit integer money input defaulting to VND.
- tables/number-column | NumberColumn | Right-aligned tabular numeric column for list tables.
:::
