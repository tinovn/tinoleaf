---
title: MoneyEntry
navTitle: MoneyEntry
groupTitle: Infolist entries
description: Read-only currency entry for IntegerValue columns in Rust, defaulting to VND (450.000 đ / ₫450,000) and supporting ISO 4217 currencies with minor units.
order: 55.3
---

`MoneyEntry` binds to an integer column (`IntegerValue`) storing amounts in minor units (dong for `VND`, cents for `USD`) so monetary math stays exact. By default it formats `VND` with zero decimals (`450.000 đ` in Vietnamese, `₫450,000` in English).

:::showcase entry-money

## Usage {#usage}

```rust check="InfolistSection,MoneyEntry,make,aside,entry,label,currency,decimals"
InfolistSection::make("Order value")
    .aside()
    .entry(MoneyEntry::make(Order::total).label("Total"))
    .entry(MoneyEntry::make(Order::total).label("Export (USD)").currency("USD").decimals(2))
```

## Options {#options}

### `make` {#make}

Create a money entry from an `IntegerValue` column, defaulting to `"VND"` and `0` decimals.

```rust check="MoneyEntry,make"
MoneyEntry::make(Order::total)
```

### `label` {#label}

Set the entry label.

```rust check="MoneyEntry,make,label"
MoneyEntry::make(Order::total).label("Total")
```

### `currency` {#currency}

Set the ISO 4217 currency code (default `"VND"`).

```rust check="MoneyEntry,make,currency"
MoneyEntry::make(Order::total).currency("USD")
```

### `decimals` {#decimals}

Set the minor-unit exponent (for example `2` when values store cents: `1850` renders `$18.50`). Omit for zero-decimal currencies like `VND`.

```rust check="MoneyEntry,make,currency,decimals"
MoneyEntry::make(Order::total).currency("USD").decimals(2)
```

### `column_span_full` {#column-span-full}

Span the full row inside a multi-column infolist section.

```rust check="MoneyEntry,make,column_span_full"
MoneyEntry::make(Order::total).column_span_full()
```

:::cards
- infolists/number-entry | NumberEntry | Read-only numeric entry with unit suffix.
- tables/money-column | MoneyColumn | Matching currency column on list tables.
:::
