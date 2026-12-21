---
title: DateEntry
navTitle: DateEntry
groupTitle: Infolist entries
description: Read-only date and datetime entry in PHP with DateEntry, supporting explicit date() or datetime() formats and rendering semantic <time> elements in the panel timezone.
order: 55.6
---

`DateEntry::make($column)` reads a date or timestamp column on the Eloquent model, defaulting to `format: "datetime"` (or inferring `"date"` from `date` `$casts`) and allowing explicit `->date()` or `->datetime()` selection. The renderer outputs a semantic `<time dateTime="...">` element formatted in the panel locale and timezone (`14/12/2026 09:30` in Vietnamese, `14 Dec 2026, 09:30` in English).

:::showcase entry-date

## Usage {#usage}

```php check="InfolistSection,DateEntry,entry,label,columnSpanFull"
InfolistSection::make('Order details')
    ->entry(DateEntry::make('placed_at')->label('Placed at')->columnSpanFull());
```

## Options {#options}

### `DateEntry::make` {#make}

Create a date entry from a model date or datetime column name.

```php check="DateEntry"
DateEntry::make('placed_at');
```

### `date` and `datetime` {#format}

Explicitly set `->date()` (date only, `format: "date"`) or `->datetime()` (date and time, `format: "datetime"`).

```php check="DateEntry,date,datetime"
DateEntry::make('delivery_date')->date();
DateEntry::make('placed_at')->datetime();
```

### `label` {#label}

Set the display label for the date entry.

```php check="DateEntry,label"
DateEntry::make('placed_at')->label('Placed at');
```

### `columnSpanFull` {#column-span-full}

Span the full width of a multi-column infolist section.

```php check="DateEntry,columnSpanFull"
DateEntry::make('placed_at')->columnSpanFull();
```

:::cards
- tables/date-column | DateColumn | Matching date and datetime column on PHP list tables.
- forms/date-time-picker | DateTimePicker | RFC 3339 date-time field in the panel timezone.
:::
