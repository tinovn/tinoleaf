---
title: DateRangeFilter
navTitle: DateRangeFilter
groupTitle: Filters
description: Inclusive from..to date-range filter for date.Date or time.Time fields in Go with open bounds, quick presets, and panel-timezone midnight conversion.
order: 50.85
---

`tinoleaf.NewDateRangeFilter` filters rows via `?filter[<field>]=<from>..<to>` (`YYYY-MM-DD`). It supports closed ranges (`2026-12-01..2026-12-22`), open-ended bounds (`2026-12-01..` or `..2026-12-22`), quick presets (*Today / 7 days / 30 days / This month*), `MinDate` / `MaxDate` bounds, and `panel.timezone` midnight boundary conversion for `time.Time` fields.

:::showcase filter-date-range

## Usage {#usage}

```go check="NewTable,Filter,NewDateRangeFilter,Label,Presets,MinDate,MaxDate"
tinoleaf.NewTable().Filter(
	tinoleaf.NewDateRangeFilter(&o.PlacedAt).
		Label("Placed date").
		Presets().
		MinDate("2025-01-01").
		MaxDate("2027-12-31"),
)
```

## Options {#options}

### `NewDateRangeFilter` and timezone boundaries {#new-date-range-filter}

`tinoleaf.NewDateRangeFilter(&m.Field)` accepts a pointer to any `TemporalValue` field (`date.Date`, `*date.Date`, `time.Time`, or `*time.Time`):

- **Plain `date.Date` fields:** compared inclusively as calendar dates (`col >= from AND col <= to`).
- **`time.Time` fields:** converted in `panel.timezone` (such as `Asia/Ho_Chi_Minh`) to the half-open interval `[from 00:00:00, (to + 1 day) 00:00:00)` so records created later on day `to` are never missed.

```go check="NewDateRangeFilter,Label"
tinoleaf.NewDateRangeFilter(&o.PlacedAt).Label("Placed date")
```

### `Presets` {#presets}

Renders a quick-range selector (*Today*, *7 days*, *30 days*, *This month*) next to `DateRangeInput` on the filter bar.

```go check="NewDateRangeFilter,Label,Presets"
tinoleaf.NewDateRangeFilter(&o.PlacedAt).
	Label("Placed date").
	Presets()
```

### `DefaultRange`, `DefaultFrom`, `DefaultTo` {#defaults}

Emits default bounds in `_schema` so the renderer populates the URL when opening the list without `filter[<name>]`. `tinoleaf.New` validates real `YYYY-MM-DD` calendar dates and enforces `default_from <= default_to` at boot.

```go check="NewDateRangeFilter,DefaultRange"
tinoleaf.NewDateRangeFilter(&o.PlacedAt).DefaultRange("2026-12-01", "2026-12-31")
```

### `MinDate` and `MaxDate` {#bounds}

Enforces earliest and latest allowed dates in both the picker and server-side HTTP validation (`422` at `errors["filter.<name>"]` if out of range).

```go check="NewDateRangeFilter,MinDate,MaxDate"
tinoleaf.NewDateRangeFilter(&o.PlacedAt).
	MinDate("2026-01-01").
	MaxDate("2026-12-31")
```

## HTTP parameter validation (`422`) {#http-contract}

- Empty values `""` and `".."` are ignored (treated as unfiltered).
- Malformed strings, non-existent calendar dates (`2026-02-30`), or `from > to` return `422 ValidationError` under `filter.<name>` on both `GET _rows/{resource}` and `GET _export/{resource}`.

:::cards
- tables/advanced-filters | Sentence advanced filters | Combine up to 10 flat all/any natural-language conditions inside the Filters button.
- tables/select-filter | SelectFilter | Dropdown, pill chip strip, and remote relationship filters.
:::
