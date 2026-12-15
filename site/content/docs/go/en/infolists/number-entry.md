---
title: NumberEntry
navTitle: NumberEntry
groupTitle: Infolist entries
description: Read-only numeric entry for NumberValue fields in Go with locale grouping, tabular numerals, fixed decimals, and unit suffix.
order: 55.2
---

`tinoleaf.NewNumberEntry` accepts a pointer to a numeric field (`NumberValue`: integers, `float32`, `float64`, or pointers to those types) and formats digits with `tabular-nums` according to the panel locale (`1.240 món` in Vietnamese, `1,240 items` in English). `null` values render a muted `—`.

:::showcase entry-number

## Usage {#usage}

```go check="NewInfolistSection,NewNumberEntry,Aside,Entry,Label,Decimals,Suffix"
tinoleaf.NewInfolistSection("Order value").
	Aside().
	Entry(tinoleaf.NewNumberEntry(&o.ItemsCount).Label("Items").Suffix("items")).
	Entry(tinoleaf.NewNumberEntry(&o.ItemsCount).Label("Rate").Decimals(2).Suffix("%"))
```

## Options {#options}

### `NewNumberEntry` {#new-number-entry}

Create a number entry from any `NumberValue` field pointer. Non-numeric fields fail `go build`.

```go check="NewNumberEntry"
tinoleaf.NewNumberEntry(&o.ItemsCount)
```

### `Label` {#label}

Set the entry label.

```go check="NewNumberEntry,Label"
tinoleaf.NewNumberEntry(&o.ItemsCount).Label("Items")
```

### `Decimals` {#decimals}

Fix the number of digits shown after the decimal separator (`uint8`). Omit for whole numbers.

```go check="NewNumberEntry,Decimals"
tinoleaf.NewNumberEntry(&o.ItemsCount).Decimals(2)
```

### `Suffix` {#suffix}

Append a unit string after the formatted number with a non-breaking space.

```go check="NewNumberEntry,Suffix"
tinoleaf.NewNumberEntry(&o.ItemsCount).Suffix("items")
```

### `ColumnSpanFull` {#column-span-full}

Span the full width of a multi-column infolist section.

```go check="NewNumberEntry,ColumnSpanFull"
tinoleaf.NewNumberEntry(&o.ItemsCount).ColumnSpanFull()
```

:::cards
- infolists/money-entry | MoneyEntry | Format minor-unit integer currency amounts.
- tables/number-column | NumberColumn | Matching numeric column on Go list tables.
:::
