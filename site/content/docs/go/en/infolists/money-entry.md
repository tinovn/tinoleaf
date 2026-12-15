---
title: MoneyEntry
navTitle: MoneyEntry
groupTitle: Infolist entries
description: Read-only currency entry for IntegerValue fields in Go, defaulting to VND (450.000 đ / ₫450,000) and supporting ISO 4217 currencies with minor units.
order: 55.3
---

`tinoleaf.NewMoneyEntry` accepts an integer field pointer (`IntegerValue`) storing amounts in minor units (dong for `VND`, cents for `USD`) so monetary math stays exact. By default it formats `VND` with zero decimals (`450.000 đ` in Vietnamese, `₫450,000` in English).

:::showcase entry-money

## Usage {#usage}

```go check="NewInfolistSection,NewMoneyEntry,Aside,Entry,Label,Currency,Decimals"
tinoleaf.NewInfolistSection("Order value").
	Aside().
	Entry(tinoleaf.NewMoneyEntry(&o.Total).Label("Total")).
	Entry(tinoleaf.NewMoneyEntry(&o.Total).Label("Export (USD)").Currency("USD").Decimals(2))
```

## Options {#options}

### `NewMoneyEntry` {#new-money-entry}

Create a money entry from an `IntegerValue` field pointer, defaulting to `"VND"` and `0` decimals.

```go check="NewMoneyEntry"
tinoleaf.NewMoneyEntry(&o.Total)
```

### `Label` {#label}

Set the entry label.

```go check="NewMoneyEntry,Label"
tinoleaf.NewMoneyEntry(&o.Total).Label("Total")
```

### `Currency` {#currency}

Set the ISO 4217 currency code (default `"VND"`).

```go check="NewMoneyEntry,Currency"
tinoleaf.NewMoneyEntry(&o.Total).Currency("USD")
```

### `Decimals` {#decimals}

Set the minor-unit exponent (`uint8`, for example `2` when values store cents: `1850` renders `$18.50`). Omit for zero-decimal currencies like `VND`.

```go check="NewMoneyEntry,Currency,Decimals"
tinoleaf.NewMoneyEntry(&o.Total).Currency("USD").Decimals(2)
```

### `ColumnSpanFull` {#column-span-full}

Span the full row inside a multi-column infolist section.

```go check="NewMoneyEntry,ColumnSpanFull"
tinoleaf.NewMoneyEntry(&o.Total).ColumnSpanFull()
```

:::cards
- infolists/number-entry | NumberEntry | Read-only numeric entry with unit suffix.
- tables/money-column | MoneyColumn | Matching currency column on Go list tables.
:::
