---
title: NumberEntry
navTitle: NumberEntry
groupTitle: Infolist entries
description: Read-only numeric entry for NumberValue columns in Rust with locale grouping, tabular numerals, fixed decimals, and unit suffix.
order: 55.2
---

`NumberEntry` binds to a numeric column (`NumberValue`: integers, `f32`, `f64`, or `Option`) and formats digits with `tabular-nums` according to the panel locale (`1.240 món` in Vietnamese, `1,240 items` in English). `null` values render a muted `—`.

:::showcase entry-number

## Usage {#usage}

```rust check="InfolistSection,NumberEntry,make,aside,entry,label,decimals,suffix"
InfolistSection::make("Order value")
    .aside()
    .entry(NumberEntry::make(Order::items_count).label("Items").suffix("items"))
    .entry(NumberEntry::make(Order::items_count).label("Rate").decimals(2).suffix("%"))
```

## Options {#options}

### `make` {#make}

Create a number entry from any `NumberValue` column on model `M`. Non-numeric columns fail `cargo build`.

```rust check="NumberEntry,make"
NumberEntry::make(Order::items_count)
```

### `label` {#label}

Set the entry label.

```rust check="NumberEntry,make,label"
NumberEntry::make(Order::items_count).label("Items")
```

### `decimals` {#decimals}

Fix the number of digits shown after the decimal separator. Omit for whole numbers.

```rust check="NumberEntry,make,decimals"
NumberEntry::make(Order::items_count).decimals(2)
```

### `suffix` {#suffix}

Append a unit string after the formatted number with a non-breaking space.

```rust check="NumberEntry,make,suffix"
NumberEntry::make(Order::items_count).suffix("items")
```

### `column_span_full` {#column-span-full}

Span the full width of a multi-column infolist section.

```rust check="NumberEntry,make,column_span_full"
NumberEntry::make(Order::items_count).column_span_full()
```

:::cards
- infolists/money-entry | MoneyEntry | Format minor-unit integer currency amounts.
- tables/number-column | NumberColumn | Matching numeric column on list tables.
:::
