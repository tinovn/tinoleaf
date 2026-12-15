---
title: DatePicker
navTitle: DatePicker
groupTitle: Fields
description: Timezone-free YYYY-MM-DD calendar input for DateValue (date.Date) fields in Go.
order: 40.7
---

`tinoleaf.NewDatePicker` accepts a `DateValue` field pointer (`date.Date` or `*date.Date` from Laravel Go). Values travel across `schema/v1` JSON as exact `YYYY-MM-DD` strings (or `null` when cleared) without browser timezone shifting.

:::showcase field-date

## Usage {#usage}

```go check="NewDatePicker,Label,Hint,Required"
tinoleaf.NewDatePicker(&promo.StartsOn).
	Label("Start date").
	Hint("Evaluated as a calendar day without timezone offset.").
	Required()
```

## Options {#options}

### `NewDatePicker` {#new-date-picker}

Creates a date picker bound to a `date.Date` or `*date.Date` field pointer (passing `time.Time` fails `go build` so you use `NewDateTimePicker` instead).

```go check="NewDatePicker"
tinoleaf.NewDatePicker(&promo.StartsOn)
```

### `Label`, `Required`, `Disabled` {#state}

Sets the visible label, required indicator, or read-only disabled state.

```go check="NewDatePicker,Label,Required,Disabled"
tinoleaf.NewDatePicker(&promo.StartsOn).Label("Effective date").Required()
tinoleaf.NewDatePicker(&promo.EndsOn).Disabled()
```

### `Hint`, `Placeholder`, `ColumnSpanFull` {#assist}

Attaches helper copy, placeholder text, or a full-row grid span.

```go check="NewDatePicker,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewDatePicker(&promo.StartsOn).
	Placeholder("YYYY-MM-DD").
	Hint("ISO 8601 calendar date.").
	ColumnSpanFull()
```

## Testing {#testing}

```go check="ActingAs,PatchJSON,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/promotions/1", map[string]any{
		"starts_on": "2026-12-20",
	}).
	AssertOK()
```

:::cards
- forms/date-time-picker | DateTimePicker | Date and wall-clock time input in the panel timezone.
- tables/date-column | DateColumn | Formatted `<time>` column for dates and timestamps.
:::
