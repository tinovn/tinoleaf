---
title: DateRangeFilter
navTitle: DateRangeFilter
groupTitle: Filters
description: Inclusive from..to date-range filter for Date or Timestamp columns in Rust with open bounds, quick presets, and panel-timezone midnight conversion.
order: 50.85
---

`DateRangeFilter` filters table rows via `?filter[<column>]=<from>..<to>` (`YYYY-MM-DD`). It supports closed ranges (`2026-12-01..2026-12-22`), open-ended bounds (`2026-12-01..` or `..2026-12-22`), quick presets (*Today / 7 days / 30 days / This month*), `min_date` / `max_date` constraints, and `panel.timezone` midnight boundary conversion for `Timestamp` columns.

:::showcase filter-date-range

## Usage {#usage}

```rust check="Table,DateRangeFilter,make,label,presets,min_date,max_date,filter"
Table::new().filter(
    DateRangeFilter::make(Order::placed_at)
        .label("Placed date")
        .presets()
        .min_date("2025-01-01")
        .max_date("2027-12-31"),
)
```

## Options {#options}

### `make` and timezone boundaries {#make}

`DateRangeFilter::make(Column)` accepts any `TemporalValue` column (`civil::Date`, `Timestamp`, or `Option<...>`):

- **Plain `Date` columns:** compared inclusively as calendar dates (`col >= from AND col <= to`).
- **`Timestamp` columns:** converted in `panel.timezone` (such as `Asia/Ho_Chi_Minh`) to the half-open interval `[from 00:00:00, (to + 1 day) 00:00:00)` so records created later on day `to` are never dropped.

```rust check="DateRangeFilter,make,label"
DateRangeFilter::make(Order::placed_at).label("Placed date")
```

### `presets` {#presets}

Renders a quick-range selector (*Today*, *7 days*, *30 days*, *This month*) next to `DateRangeInput` on the filter bar, resolved against today's calendar date in `panel.timezone`.

```rust check="DateRangeFilter,make,label,presets"
DateRangeFilter::make(Order::placed_at)
    .label("Placed date")
    .presets()
```

### `default_range`, `default_from`, `default_to` {#defaults}

Emits default bounds in `_schema` so the renderer populates the URL when opening the list without `filter[<name>]`. `Panel::check` validates real `YYYY-MM-DD` calendar dates and enforces `default_from <= default_to` at boot.

```rust check="DateRangeFilter,make,default_range"
DateRangeFilter::make(Order::placed_at).default_range("2026-12-01", "2026-12-31")
```

### `min_date` and `max_date` {#bounds}

Enforces earliest and latest allowed dates in both the date picker and server-side HTTP validation (out-of-range dates return `422` at `errors["filter.<name>"]`).

```rust check="DateRangeFilter,make,min_date,max_date"
DateRangeFilter::make(Order::placed_at)
    .min_date("2026-01-01")
    .max_date("2026-12-31")
```

## HTTP parameter validation (`422`) {#http-contract}

- Empty values `""` and `".."` are ignored (treated as unfiltered).
- Malformed strings, non-existent calendar dates (`2026-02-30`), or `from > to` return `422 ValidationError` under `filter.<name>` on both `GET _rows/{resource}` and `GET _export/{resource}`.

:::cards
- tables/advanced-filters | Sentence advanced filters | Combine up to 10 flat all/any natural-language conditions inside the Filters button.
- tables/select-filter | SelectFilter | Dropdown, pill chip strip, and remote relationship filters.
:::
