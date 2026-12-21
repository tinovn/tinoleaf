---
title: DateRangeFilter
navTitle: DateRangeFilter
groupTitle: Filters
description: Inclusive from..to date-range filter for DATE or DATETIME/TIMESTAMP columns in PHP with open bounds, quick presets, and panel-timezone midnight conversion.
order: 50.85
---

`DateRangeFilter::make($column)` filters rows via `?filter[<column>]=<from>..<to>` (`YYYY-MM-DD`). It supports closed ranges (`2026-12-01..2026-12-22`), open-ended bounds (`2026-12-01..` or `..2026-12-22`), quick presets (*Today / 7 days / 30 days / This month*), `minDate` / `maxDate` constraints, and `panel->getTimezone()` midnight boundary conversion for `DATETIME`/`TIMESTAMP` columns.

:::showcase filter-date-range

## Usage {#usage}

```php check="Table,DateRangeFilter,filter,label,presets,minDate,maxDate"
use Tinoleaf\Tables\Filters\DateRangeFilter;
use Tinoleaf\Tables\Table;

Table::make()->filter(
    DateRangeFilter::make('placed_at')
        ->label('Placed date')
        ->presets()
        ->minDate('2025-01-01')
        ->maxDate('2027-12-31'),
);
```

## Options {#options}

### `DateRangeFilter::make` and timezone boundaries {#make}

Tinoleaf resolves the underlying column format from a matching `DateColumn` or the Eloquent model's `$casts` (or you can set `->date()` / `->datetime()` explicitly):

- **Plain `DATE` columns:** compared inclusively as calendar dates (`whereDate >= from` and `whereDate <= to`).
- **`DATETIME` / `TIMESTAMP` columns:** converted in the panel's timezone (such as `Asia/Ho_Chi_Minh`) to the half-open interval `[from 00:00:00, (to + 1 day) 00:00:00)` before querying the database.

```php check="DateRangeFilter,label,datetime"
DateRangeFilter::make('placed_at')
    ->label('Placed date')
    ->datetime();
```

### `presets` {#presets}

Renders a quick-range selector (*Today*, *7 days*, *30 days*, *This month*) next to `DateRangeInput` on the filter bar.

```php check="DateRangeFilter,label,presets"
DateRangeFilter::make('placed_at')
    ->label('Placed date')
    ->presets();
```

### `defaultRange`, `defaultFrom`, `defaultTo` {#defaults}

Emits default bounds in `_schema` so the renderer populates the URL when opening the list without `filter[<name>]`. `Panel::check()` validates real `YYYY-MM-DD` calendar dates and enforces `default_from <= default_to`.

```php check="DateRangeFilter,defaultRange"
DateRangeFilter::make('placed_at')->defaultRange('2026-12-01', '2026-12-31');
```

### `minDate` and `maxDate` {#bounds}

Enforces earliest and latest allowed dates in both the picker and server-side HTTP validation (`422` at `errors["filter.<name>"]` if out of range).

```php check="DateRangeFilter,minDate,maxDate"
DateRangeFilter::make('placed_at')
    ->minDate('2026-01-01')
    ->maxDate('2026-12-31');
```

## HTTP parameter validation (`422`) {#http-contract}

- Empty values `''` and `'..'` are ignored (treated as unfiltered).
- Malformed strings, non-existent calendar dates (`2026-02-30`), or `from > to` return `422 ValidationError` under `filter.<name>` on both `GET _rows/{resource}` and `GET _export/{resource}`.

:::cards
- tables/advanced-filters | Sentence advanced filters | Combine up to 10 flat all/any natural-language conditions inside the Filters button.
- tables/select-filter | SelectFilter | Dropdown, pill chip strip, and remote relationship filters.
:::
