---
title: MoneyInput
navTitle: MoneyInput
groupTitle: Fields
description: IME-safe integer currency input for IntegerValue columns in Rust, defaulting to VND (min 0) with full ISO 4217 minor-unit support.
order: 40.6
---

`MoneyInput` accepts only `IntegerValue` columns (`i16`, `i32`, `i64`, `u16`, `u32`, and `Option` variants) so monetary values are always exchanged as **exact integers in the smallest currency unit**—never floating-point approximations. It defaults to `currency("VND")`, `decimals(0)`, and `min(0)`, rendered with Tino Design System v2's IME-safe `MoneyInput`.

:::showcase field-money

## Usage {#usage}

```rust check="MoneyInput,make,label,required,currency,decimals,min,max,default"
let vnd_price = MoneyInput::make(Product::price)
    .label("Price")
    .min(0)
    .max(500_000_000)
    .required();

let usd_price = MoneyInput::make(Order::total)
    .label("Export price")
    .currency("USD")
    .decimals(2)
    .default(1999);
```

## Options {#options}

### `make` {#make}

Creates a money input bound to an integer model column (defaults to `VND`, `0` decimals, `min(0)`). Passing `f64` or `String` fails `cargo build`.

```rust check="MoneyInput,make"
MoneyInput::make(Product::price)
```

### `currency` {#currency}

Sets the 3-letter uppercase ISO 4217 currency code (`"VND"`, `"USD"`, `"EUR"`).

```rust check="MoneyInput,make,currency"
MoneyInput::make(Order::total).currency("USD")
```

### `decimals` {#decimals}

Sets how many fractional digits the integer minor unit represents (`0` for VND/JPY; `2` for USD cents so `1999` displays as `19.99` / `19,99`).

```rust check="MoneyInput,make,currency,decimals"
MoneyInput::make(Order::total).currency("USD").decimals(2)
```

### `min`, `max` {#bounds}

Sets minimum and maximum integer minor-unit amounts. `MoneyInput` defaults to `min(0)`; call `.min(-100_000_000)` when refund adjustments require negative amounts.

```rust check="MoneyInput,make,min,max"
MoneyInput::make(Product::price).min(0).max(100_000_000)
```

### `default` {#default}

Pre-fills a default integer minor-unit amount on `{path}/{slug}/create`.

```rust check="MoneyInput,make,default"
MoneyInput::make(Product::price).default(45_000)
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Supports every shared Tinoleaf form field modifier.

```rust check="MoneyInput,make,label,required,disabled,hint,placeholder,column_span_full"
MoneyInput::make(Product::price)
    .label("Retail price")
    .hint("Integer VND amount, VAT included.")
    .required()
```

## Testing {#testing}

```rust check="post,acting_as,json,assert_status"
let negative = app
    .post("/admin/_records/products")
    .acting_as(&admin)
    .json(serde_json::json!({ "name": "Cake", "sku": "BK-0999", "price": -1, "category_id": 1 }))
    .await;
negative.assert_status(422);
```

:::cards
- tables/money-column | MoneyColumn | Formatted currency column (`390.000 đ` / `₫390,000`) in list tables.
- core-concepts/localization-and-money | Localization, VND and time zones | Minor-unit integer money rules across `schema/v1`.
:::
