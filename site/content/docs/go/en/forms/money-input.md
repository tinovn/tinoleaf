---
title: MoneyInput
navTitle: MoneyInput
groupTitle: Fields
description: IME-safe integer currency input for IntegerValue fields in Go, defaulting to VND (Min 0) with full ISO 4217 minor-unit support.
order: 40.6
---

`tinoleaf.NewMoneyInput` accepts only `IntegerValue` field pointers (Go integer types and integer pointers) so monetary values are always exchanged as **exact integers in the smallest currency unit**—never `float64` approximations. It defaults to `Currency("VND")`, `Decimals(0)`, and `Min(0)`.

:::showcase field-money

## Usage {#usage}

```go check="NewMoneyInput,Label,Min,Max,Required,Currency,Decimals,Default"
vndPrice := tinoleaf.NewMoneyInput(&p.Price).
	Label("Price").
	Min(0).
	Max(500_000_000).
	Required()

usdPrice := tinoleaf.NewMoneyInput(&o.Total).
	Label("Export price").
	Currency("USD").
	Decimals(2).
	Default(1999)
```

## Options {#options}

### `NewMoneyInput` {#new-money-input}

Creates a money input bound to an integer field pointer (defaults to `VND`, `0` decimals, `Min(0)`). Passing `float64` or `string` fails `go build`.

```go check="NewMoneyInput"
tinoleaf.NewMoneyInput(&p.Price)
```

### `Currency` {#currency}

Sets the 3-letter uppercase ISO 4217 currency code (`"VND"`, `"USD"`, `"EUR"`).

```go check="NewMoneyInput,Currency"
tinoleaf.NewMoneyInput(&o.Total).Currency("USD")
```

### `Decimals` {#decimals}

Sets how many fractional digits the integer minor unit represents (`0` for VND; `2` for USD cents so `1999` displays as `19.99` / `19,99`).

```go check="NewMoneyInput,Currency,Decimals"
tinoleaf.NewMoneyInput(&o.Total).Currency("USD").Decimals(2)
```

### `Min`, `Max` {#bounds}

Sets `int64` minimum and maximum minor-unit bounds (`NewMoneyInput` defaults to `Min(0)`; call `.Min(-100_000_000)` when negative refund adjustments are needed).

```go check="NewMoneyInput,Min,Max"
tinoleaf.NewMoneyInput(&p.Price).Min(0).Max(100_000_000)
```

### `Default` {#default}

Pre-fills a default `int64` minor-unit amount on `{path}/{slug}/create`.

```go check="NewMoneyInput,Default"
tinoleaf.NewMoneyInput(&p.Price).Default(45_000)
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Supports every shared Tinoleaf Go form field modifier.

```go check="NewMoneyInput,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewMoneyInput(&p.Price).
	Label("Retail price").
	Hint("Integer VND amount, VAT included.").
	Required()
```

## Testing {#testing}

```go check="ActingAs,PostJSON,AssertStatus"
client.ActingAs(adminUser).
	PostJSON("/admin/_records/products", map[string]any{
		"name":        "Cake",
		"sku":         "BK-0999",
		"price":       -1,
		"category_id": 1,
	}).
	AssertStatus(422)
```

:::cards
- tables/money-column | MoneyColumn | Formatted currency column (`390.000 đ` / `₫390,000`) in Go list tables.
- core-concepts/localization-and-money | Localization, VND and time zones | Minor-unit integer money rules across `schema/v1`.
:::
