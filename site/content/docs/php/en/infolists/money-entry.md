---
title: MoneyEntry
navTitle: MoneyEntry
groupTitle: Infolist entries
description: Read-only currency entry for integer columns in PHP, defaulting to VND (450.000 đ / ₫450,000) and supporting ISO 4217 currencies with minor units.
order: 55.3
---

`MoneyEntry::make($column)` reads an integer column storing amounts in minor units (dong for `VND`, cents for `USD`) so monetary math stays exact. By default it formats `VND` with zero decimals (`450.000 đ` in Vietnamese, `₫450,000` in English).

:::showcase entry-money

## Usage {#usage}

```php check="InfolistSection,MoneyEntry,aside,entry,label,currency,decimals"
InfolistSection::make('Order value')
    ->aside()
    ->entry(MoneyEntry::make('total')->label('Total'))
    ->entry(MoneyEntry::make('total')->label('Export (USD)')->currency('USD')->decimals(2));
```

## Options {#options}

### `MoneyEntry::make` {#make}

Create a money entry from an integer column name, defaulting to `'VND'` and `0` decimals.

```php check="MoneyEntry"
MoneyEntry::make('total');
```

### `label` {#label}

Set the entry label.

```php check="MoneyEntry,label"
MoneyEntry::make('total')->label('Total');
```

### `currency` {#currency}

Set the ISO 4217 currency code (default `'VND'`).

```php check="MoneyEntry,currency"
MoneyEntry::make('total')->currency('USD');
```

### `decimals` {#decimals}

Set the minor-unit exponent (for example `2` when values store cents: `1850` renders `$18.50`). Omit for zero-decimal currencies like `VND`.

```php check="MoneyEntry,currency,decimals"
MoneyEntry::make('total')->currency('USD')->decimals(2);
```

### `columnSpanFull` {#column-span-full}

Span the full row inside a multi-column infolist section.

```php check="MoneyEntry,columnSpanFull"
MoneyEntry::make('total')->columnSpanFull();
```

:::cards
- infolists/number-entry | NumberEntry | Read-only numeric entry with unit suffix.
- tables/money-column | MoneyColumn | Matching currency column on PHP list tables.
:::
