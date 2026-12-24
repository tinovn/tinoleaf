---
title: DateColumn
navTitle: DateColumn
groupTitle: Columns
description: Semantic <time> column in PHP with DateColumn, supporting explicit date() or datetime() formats in the panel timezone.
order: 50.6
---

`DateColumn::make($column)` reads a date or timestamp column on the Eloquent model, defaulting to `format: "datetime"` (or inferring `"date"` from `date` `$casts`) and supporting explicit `->date()` or `->datetime()` calls. The renderer draws a `<time dateTime="...">` element formatted in the panel's language and timezone.

:::showcase column-date

## Usage {#usage}

```php check="DateColumn,label,sortable,hideBelow,Breakpoint"
DateColumn::make('placed_at')
    ->label('Placed at')
    ->sortable()
    ->hideBelow(Breakpoint::Md);
```

## Options {#options}

### `DateColumn::make` {#make}

Creates a temporal column from a date or datetime column name.

```php check="DateColumn"
DateColumn::make('placed_at');
```

### `date` and `datetime` {#format}

Explicitly emit `format: "date"` with `->date()` or `format: "datetime"` with `->datetime()`.

```php check="DateColumn,date,datetime"
DateColumn::make('delivery_date')->date();
DateColumn::make('placed_at')->datetime();
```

### `label` {#label}

Sets the visible column header.

```php check="DateColumn,label"
DateColumn::make('placed_at')->label('Order date');
```

### `sortable` {#sortable}

Enables chronological sorting (`Table::defaultSort('placed_at', SortDirection::Desc)`).

```php check="DateColumn,sortable"
DateColumn::make('placed_at')->sortable();
```

### `hideBelow` {#hide-below}

Hides the column below `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`), or `Breakpoint::Xl` (`1280 px`).

```php check="DateColumn,hideBelow,Breakpoint"
DateColumn::make('placed_at')->hideBelow(Breakpoint::Lg);
```

## Testing {#testing}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/orders?sort=placed_at&dir=desc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- forms/date-picker | DatePicker | Calendar date picker (`YYYY-MM-DD`).
- forms/date-time-picker | DateTimePicker | Timezone-aware RFC 3339 date-time input.
:::
