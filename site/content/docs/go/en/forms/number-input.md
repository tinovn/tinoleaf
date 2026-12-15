---
title: NumberInput
navTitle: NumberInput
groupTitle: Fields
description: Locale-aware integer and decimal input for NumberValue fields in Go, supporting generic Min/Max bounds, Step, Suffix, and Default.
order: 40.5
---

`tinoleaf.NewNumberInput` accepts a `NumberValue` field pointer (signed/unsigned integers, `float32`, `float64`, and pointers). The renderer formats group and decimal separators according to the panel language (`1.500,5` in `tinoleaf.Vi`, `1,500.5` in `tinoleaf.En`) and blocks `-` when `.Min(0)` is non-negative.

:::showcase field-number

## Usage {#usage}

```go check="NewNumberInput,Label,Min,Max,Step,Suffix,Default"
tinoleaf.NewNumberInput(&p.Stock).
	Label("Stock").
	Min(0).
	Max(10_000).
	Step(1).
	Suffix("pcs").
	Default(0)
```

## Options {#options}

### `NewNumberInput` {#new-number-input}

Creates a numeric input bound to an integer or floating-point field pointer.

```go check="NewNumberInput"
tinoleaf.NewNumberInput(&p.Stock)
```

### `Min`, `Max` {#bounds}

Sets lower and upper `NumberLiteral` bounds (passing `NaN` or `Inf` panics immediately at panel setup).

```go check="NewNumberInput,Min,Max"
tinoleaf.NewNumberInput(&p.Stock).Min(0).Max(10_000)
```

### `Step` {#step}

Sets the numeric step granularity (`1` for whole items, `0.5` for decimal weights).

```go check="NewNumberInput,Step"
tinoleaf.NewNumberInput(&p.Stock).Step(1)
```

### `Suffix` {#suffix}

Renders a unit label (`"pcs"`, `"kg"`, `"%"`) inside the trailing edge of the input.

```go check="NewNumberInput,Suffix"
tinoleaf.NewNumberInput(&p.Stock).Suffix("pcs")
```

### `Default` {#default}

Pre-fills a default numeric value on `{path}/{slug}/create`.

```go check="NewNumberInput,Default"
tinoleaf.NewNumberInput(&p.Stock).Default(0)
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Supports every shared Tinoleaf Go form field modifier.

```go check="NewNumberInput,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewNumberInput(&p.Stock).
	Label("Available stock").
	Hint("Below 10 triggers the low-stock KPI on the dashboard.").
	Required()
```

## Testing {#testing}

```go check="ActingAs,PostJSON,AssertStatus"
client.ActingAs(adminUser).
	PostJSON("/admin/_records/products", map[string]any{
		"name":        "Cake",
		"sku":         "BK-0999",
		"price":       50_000,
		"stock":       -1,
		"category_id": 1,
	}).
	AssertStatus(422)
```

:::cards
- forms/money-input | MoneyInput | Minor-unit integer money input defaulting to VND.
- tables/number-column | NumberColumn | Right-aligned tabular numeric column for Go list tables.
:::
