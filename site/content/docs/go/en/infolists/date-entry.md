---
title: DateEntry
navTitle: DateEntry
groupTitle: Infolist entries
description: Read-only date and datetime entry for TemporalValue fields in Go, inferring format from the field type and rendering semantic <time> elements in the panel timezone.
order: 55.6
---

`tinoleaf.NewDateEntry` accepts a temporal field pointer (`TemporalValue`: `date.Date`, `*date.Date`, `time.Time`, or `*time.Time`) and infers `format: "date"` or `format: "datetime"` from the Go type. The renderer outputs a semantic `<time dateTime="...">` element formatted in the panel locale and timezone (`14/12/2026 09:30` in Vietnamese, `14 Dec 2026, 09:30` in English).

:::showcase entry-date

## Usage {#usage}

```go check="NewInfolistSection,NewDateEntry,Entry,Label,ColumnSpanFull"
tinoleaf.NewInfolistSection("Order details").
	Entry(tinoleaf.NewDateEntry(&o.PlacedAt).Label("Placed at").ColumnSpanFull())
```

## Options {#options}

### `NewDateEntry` {#new-date-entry}

Create a date entry from `date.Date` (emits `format: "date"`) or `time.Time` (emits `format: "datetime"`). No manual format string is required.

```go check="NewDateEntry"
tinoleaf.NewDateEntry(&o.PlacedAt)
```

### `Label` {#label}

Set the display label for the date entry.

```go check="NewDateEntry,Label"
tinoleaf.NewDateEntry(&o.PlacedAt).Label("Placed at")
```

### `ColumnSpanFull` {#column-span-full}

Span the full width of a multi-column infolist section.

```go check="NewDateEntry,ColumnSpanFull"
tinoleaf.NewDateEntry(&o.PlacedAt).ColumnSpanFull()
```

:::cards
- tables/date-column | DateColumn | Matching date and datetime column on Go list tables.
- forms/date-time-picker | DateTimePicker | RFC 3339 date-time field in the panel timezone.
:::
