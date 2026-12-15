---
title: DateEntry
navTitle: DateEntry
groupTitle: Infolist entries
description: Read-only date and datetime entry for TemporalValue columns in Rust, inferring format from the column type and rendering semantic <time> elements in the panel timezone.
order: 55.6
---

`DateEntry` binds to a temporal column (`TemporalValue`: `jiff::civil::Date` or `jiff::Timestamp`, including `Option`) and infers `format: "date"` or `format: "datetime"` at compile time. The renderer outputs a semantic `<time dateTime="...">` element formatted in the panel locale and timezone (`14/12/2026 09:30` in Vietnamese, `14 Dec 2026, 09:30` in English).

:::showcase entry-date

## Usage {#usage}

```rust check="InfolistSection,DateEntry,make,entry,label,column_span_full"
InfolistSection::make("Order details")
    .entry(DateEntry::make(Order::placed_at).label("Placed at").column_span_full())
```

## Options {#options}

### `make` {#make}

Create a date entry from a `civil::Date` column (emits `format: "date"`) or a `Timestamp` column (emits `format: "datetime"`). No manual format string is required.

```rust check="DateEntry,make"
DateEntry::make(Order::placed_at)
```

### `label` {#label}

Set the display label for the date entry.

```rust check="DateEntry,make,label"
DateEntry::make(Order::placed_at).label("Placed at")
```

### `column_span_full` {#column-span-full}

Span the full width of a multi-column infolist section.

```rust check="DateEntry,make,column_span_full"
DateEntry::make(Order::placed_at).column_span_full()
```

:::cards
- tables/date-column | DateColumn | Matching date and datetime column on list tables.
- forms/date-time-picker | DateTimePicker | RFC 3339 date-time field in the panel timezone.
:::
