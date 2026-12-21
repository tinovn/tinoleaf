---
title: NumberEntry
navTitle: NumberEntry
groupTitle: Infolist entries
description: Read-only numeric entry for numeric columns in PHP with locale grouping, tabular numerals, fixed decimals, and unit suffix.
order: 55.2
---

`NumberEntry::make($column)` reads an integer or floating-point column on the Eloquent model and formats digits with `tabular-nums` according to the panel locale (`1.240 món` in Vietnamese, `1,240 items` in English). `null` values render a muted `—`.

:::showcase entry-number

## Usage {#usage}

```php check="InfolistSection,NumberEntry,aside,entry,label,decimals,suffix"
InfolistSection::make('Order value')
    ->aside()
    ->entry(NumberEntry::make('items_count')->label('Items')->suffix('items'))
    ->entry(NumberEntry::make('rate')->label('Rate')->decimals(2)->suffix('%'));
```

## Options {#options}

### `NumberEntry::make` {#make}

Create a number entry from a numeric column name.

```php check="NumberEntry"
NumberEntry::make('items_count');
```

### `label` {#label}

Set the entry label.

```php check="NumberEntry,label"
NumberEntry::make('items_count')->label('Items');
```

### `decimals` {#decimals}

Fix the number of digits shown after the decimal separator. Omit for whole numbers.

```php check="NumberEntry,decimals"
NumberEntry::make('items_count')->decimals(2);
```

### `suffix` {#suffix}

Append a unit string after the formatted number with a non-breaking space.

```php check="NumberEntry,suffix"
NumberEntry::make('items_count')->suffix('items');
```

### `columnSpanFull` {#column-span-full}

Span the full width of a multi-column infolist section.

```php check="NumberEntry,columnSpanFull"
NumberEntry::make('items_count')->columnSpanFull();
```

:::cards
- infolists/money-entry | MoneyEntry | Format minor-unit integer currency amounts.
- tables/number-column | NumberColumn | Matching numeric column on PHP list tables.
:::
