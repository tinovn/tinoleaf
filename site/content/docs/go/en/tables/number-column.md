---
title: NumberColumn
navTitle: NumberColumn
groupTitle: Columns
description: Right-aligned tabular numeric column for NumberValue fields in Go with locale grouping, fixed decimals, and non-breaking unit suffixes.
order: 50.2
---

`tinoleaf.NewNumberColumn` accepts a `NumberValue` field pointer, right-aligns cells with `tabular-nums`, formats thousand/decimal separators in the panel language (`1.204` in `tinoleaf.Vi`, `1,204` in `tinoleaf.En`), and appends optional units after a non-breaking space (`32 pcs`).

:::showcase column-number

## Usage {#usage}

```go check="NewNumberColumn,Label,Suffix,Decimals,Sortable,HideBelow,BreakpointMd"
stock := tinoleaf.NewNumberColumn(&p.Stock).
	Label("Stock").
	Suffix("pcs").
	Sortable()

items := tinoleaf.NewNumberColumn(&o.ItemsCount).
	Label("Items").
	Decimals(0).
	Suffix("items").
	HideBelow(schema.BreakpointMd)
```

## Options {#options}

### `NewNumberColumn` {#new-number-column}

Creates a numeric column bound to a `NumberValue` field pointer.

```go check="NewNumberColumn"
tinoleaf.NewNumberColumn(&p.Stock)
```

### `Decimals` {#decimals}

Sets the exact number of fractional digits rendered.

```go check="NewNumberColumn,Decimals"
tinoleaf.NewNumberColumn(&p.Stock).Decimals(2)
```

### `Suffix` {#suffix}

Appends a unit label (`"pcs"`, `"kg"`, `"%"`) separated by `\u00a0`.

```go check="NewNumberColumn,Suffix"
tinoleaf.NewNumberColumn(&p.Stock).Suffix("pcs")
```

### `Label`, `Sortable`, `HideBelow` {#common}

Sets the column header, enables numeric sorting, and hides the column below `schema.BreakpointMd`, `schema.BreakpointLg`, or `schema.BreakpointXl`.

```go check="NewNumberColumn,Label,Sortable,HideBelow,BreakpointLg"
tinoleaf.NewNumberColumn(&p.Stock).
	Label("Stock").
	Sortable().
	HideBelow(schema.BreakpointLg)
```

### `Editable` {#editable}

Enables inline numeric editing via a controlled `Popover`, inheriting `Required`, `Min`, `Max`, `Step`, and `DisabledWhen` / `VisibleWhen` from the matching `NumberInput` in `Resource.Form` and validating via `Update`.

```go check="NewNumberColumn,Label,Suffix,Sortable,Editable"
tinoleaf.NewNumberColumn(&p.Stock).
	Label("Stock").
	Suffix("pcs").
	Sortable().
	Editable()
```

### `Sum`, `Avg`, `Min`, `Max`, `Summarize` {#summaries}

Renders numeric column aggregates in the table footer and switches instantly to ticked rows.

```go check="NewNumberColumn,Label,Suffix,Sum,Avg,Summarize,SummarySum,SummaryMax"
tinoleaf.NewNumberColumn(&p.Stock).
	Label("Stock").
	Suffix("pcs").
	Sum().
	Avg()

tinoleaf.NewNumberColumn(&o.ItemsCount).
	Label("Items").
	Summarize(schema.SummarySum, schema.SummaryMax)
```

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?sort=stock&dir=desc").
	AssertOK()
```

:::cards
- tables/summaries | Selection summary bar | Filtered server aggregates and zero-latency row selection tallies.
- tables/inline-editing | Inline cell editing | Controlled `Popover` numeric edits and `PATCH /_cell` authorization.
- forms/number-input | NumberInput | Numeric form input with bounds, steps, and suffixes.
- tables/money-column | MoneyColumn | Minor-unit integer money column defaulting to VND.
:::
