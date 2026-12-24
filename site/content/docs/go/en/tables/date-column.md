---
title: DateColumn
navTitle: DateColumn
groupTitle: Columns
description: Semantic <time> column for TemporalValue fields in Go, inferring date vs datetime formatting at compile time.
order: 50.6
---

`tinoleaf.NewDateColumn` accepts a `TemporalValue` field pointer (`date.Date`, `*date.Date`, `time.Time`, or `*time.Time`) and selects `date` or `datetime` formatting automatically at compile time. The renderer draws a `<time dateTime="...">` element formatted in the panel's language and timezone.

:::showcase column-date

## Usage {#usage}

```go check="NewDateColumn,Label,Sortable,HideBelow,BreakpointMd"
tinoleaf.NewDateColumn(&o.PlacedAt).
	Label("Placed at").
	Sortable().
	HideBelow(schema.BreakpointMd)
```

## Options {#options}

### `NewDateColumn` {#new-date-column}

Creates a temporal column from `date.Date` (emits `format: "date"`) or `time.Time` (emits `format: "datetime"`).

```go check="NewDateColumn"
tinoleaf.NewDateColumn(&o.PlacedAt)
```

### `Label` {#label}

Sets the visible column header.

```go check="NewDateColumn,Label"
tinoleaf.NewDateColumn(&o.PlacedAt).Label("Order date")
```

### `Sortable` {#sortable}

Enables chronological sorting (`Table.DefaultSort(&o.PlacedAt, tinoleaf.Desc)`).

```go check="NewDateColumn,Sortable"
tinoleaf.NewDateColumn(&o.PlacedAt).Sortable()
```

### `HideBelow` {#hide-below}

Hides the column below `schema.BreakpointMd` (`768 px`), `schema.BreakpointLg` (`1024 px`), or `schema.BreakpointXl` (`1280 px`).

```go check="NewDateColumn,HideBelow,BreakpointLg"
tinoleaf.NewDateColumn(&o.PlacedAt).HideBelow(schema.BreakpointLg)
```

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/orders?sort=placed_at&dir=desc").
	AssertOK()
```

:::cards
- forms/date-picker | DatePicker | Calendar date picker (`YYYY-MM-DD`).
- forms/date-time-picker | DateTimePicker | Timezone-aware RFC 3339 date-time input.
:::
