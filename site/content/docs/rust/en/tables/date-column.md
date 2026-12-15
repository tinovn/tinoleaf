---
title: DateColumn
navTitle: DateColumn
groupTitle: Columns
description: Semantic <time> column for TemporalValue columns in Rust, inferring date vs datetime formatting at compile time.
order: 50.6
---

`DateColumn` binds to any `TemporalValue` column (`jiff::civil::Date` or `jiff::Timestamp`, including `Option` variants) and selects `date` or `datetime` formatting automatically at compile time. The renderer draws a `<time dateTime="...">` element formatted in the panel's language and timezone (`14/12/2026 09:12` in Vietnamese, `14 Dec 2026, 09:12` in English).

:::showcase column-date

## Usage {#usage}

```rust check="DateColumn,Breakpoint,make,label,sortable,hide_below"
DateColumn::make(Order::placed_at)
    .label("Placed at")
    .sortable()
    .hide_below(Breakpoint::Md)
```

## Options {#options}

### `make` {#make}

Creates a temporal column from `civil::Date` (emits `format: "date"`) or `Timestamp` (emits `format: "datetime"`).

```rust check="DateColumn,make"
DateColumn::make(Order::placed_at)
```

### `label` {#label}

Sets the visible column header.

```rust check="DateColumn,make,label"
DateColumn::make(Order::placed_at).label("Order date")
```

### `sortable` {#sortable}

Enables chronological sorting (`Table::default_sort(Order::placed_at, SortDirection::Desc)`).

```rust check="DateColumn,make,sortable"
DateColumn::make(Order::placed_at).sortable()
```

### `hide_below` {#hide-below}

Hides the column below `Breakpoint::Md` (`768 px`) or `Breakpoint::Lg` (`1024 px`).

```rust check="DateColumn,Breakpoint,make,hide_below"
DateColumn::make(Order::placed_at).hide_below(Breakpoint::Lg)
```

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
app.get("/admin/_rows/orders?sort=placed_at&dir=desc")
    .acting_as(&admin)
    .await
    .assert_ok();
```

:::cards
- forms/date-picker | DatePicker | Calendar date picker (`YYYY-MM-DD`).
- forms/date-time-picker | DateTimePicker | Timezone-aware RFC 3339 date-time input.
:::
