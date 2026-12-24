---
title: MoneyColumn
navTitle: MoneyColumn
groupTitle: Columns
description: Integer minor-unit currency column for IntegerValue fields in Go, defaulting to VND (390.000 đ / ₫390,000) with full ISO 4217 support.
order: 50.3
---

`tinoleaf.NewMoneyColumn` accepts only `IntegerValue` field pointers so displayed currency amounts remain exact integers in the smallest unit. With the default `VND` currency, `390_000` formats as `390.000 đ` in Vietnamese and `₫390,000` in English.

:::showcase column-money

## Usage {#usage}

```go check="NewMoneyColumn,Label,Sortable,Currency,Decimals"
price := tinoleaf.NewMoneyColumn(&p.Price).Label("Price").Sortable()

export := tinoleaf.NewMoneyColumn(&o.Total).
	Label("Export").
	Currency("USD").
	Decimals(2).
	Sortable()
```

## Options {#options}

### `NewMoneyColumn` {#new-money-column}

Creates a money column bound to an integer field pointer (defaults to `Currency("VND")`, `Decimals(0)`).

```go check="NewMoneyColumn"
tinoleaf.NewMoneyColumn(&p.Price)
```

### `Currency` {#currency}

Sets the 3-letter uppercase ISO 4217 currency code (`"VND"`, `"USD"`, `"EUR"`).

```go check="NewMoneyColumn,Currency"
tinoleaf.NewMoneyColumn(&o.Total).Currency("USD")
```

### `Decimals` {#decimals}

Sets how many fractional digits the integer minor unit represents (`2` for USD cents so `1599` renders as `$15.99` / `15,99 US$`).

```go check="NewMoneyColumn,Currency,Decimals"
tinoleaf.NewMoneyColumn(&o.Total).Currency("USD").Decimals(2)
```

### `Label`, `Sortable`, `HideBelow` {#common}

Sets the column header, enables integer sorting, and hides the column below `schema.BreakpointMd`, `schema.BreakpointLg`, or `schema.BreakpointXl`.

```go check="NewMoneyColumn,Label,Sortable,HideBelow,BreakpointMd"
tinoleaf.NewMoneyColumn(&p.Price).
	Label("Price").
	Sortable().
	HideBelow(schema.BreakpointMd)
```

### `Editable` {#editable}

Enables inline currency editing via a controlled `Popover`, inheriting `Required`, `Min`, `Max`, and `DisabledWhen` / `VisibleWhen` from the matching `MoneyInput` in `Resource.Form` and validating via `Update`.

```go check="NewMoneyColumn,Label,Sortable,Editable"
tinoleaf.NewMoneyColumn(&p.Price).
	Label("Price").
	Sortable().
	Editable()
```

### `Sum`, `Avg`, `Min`, `Max`, `Summarize` {#summaries}

Enables the Excel-style selection summary bar in the table footer (server-computed across the filtered query when unselected, switching instantly in the browser to ticked rows).

```go check="NewMoneyColumn,Label,Sum,Avg,Summarize,SummaryAvg,SummaryMin,SummaryMax"
tinoleaf.NewMoneyColumn(&o.Total).
	Label("Total").
	Sum().
	Avg()

tinoleaf.NewMoneyColumn(&p.Price).
	Label("Price").
	Summarize(schema.SummaryAvg, schema.SummaryMin, schema.SummaryMax)
```

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?sort=price&dir=asc").
	AssertOK()
```

:::cards
- tables/summaries | Selection summary bar | Reconcile Sum and Average across filtered queries or ticked rows in the table footer.
- tables/inline-editing | Inline cell editing | Controlled `Popover` price edits with inline `422` validation.
- forms/money-input | MoneyInput | IME-safe integer currency input for Go forms.
- core-concepts/localization-and-money | Localization, VND and time zones | Minor-unit integer money rules across `schema/v1`.
:::
