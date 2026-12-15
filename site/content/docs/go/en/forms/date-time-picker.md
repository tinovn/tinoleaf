---
title: DateTimePicker
navTitle: DateTimePicker
groupTitle: Fields
description: Wall-clock date-time input for DateTimeValue (time.Time) fields in Go, converting in the panel timezone to RFC 3339 strings.
order: 40.8
---

`tinoleaf.NewDateTimePicker` accepts a `DateTimeValue` field pointer (`time.Time` or `*time.Time`). The renderer presents wall-clock time in `Panel.Timezone` (default `Asia/Ho_Chi_Minh`) and emits RFC 3339 strings carrying the panel's offset (such as `"2026-12-15T09:30:00+07:00"`), independent of the operator's local OS timezone.

:::showcase field-datetime

## Usage {#usage}

```go check="NewDateTimePicker,Label,Hint,Required"
tinoleaf.NewDateTimePicker(&o.PlacedAt).
	Label("Placed at").
	Hint("Shown in Asia/Ho_Chi_Minh panel time.").
	Required()
```

## Options {#options}

### `NewDateTimePicker` {#new-date-time-picker}

Creates a date-time input bound to a `time.Time` or `*time.Time` field pointer.

```go check="NewDateTimePicker"
tinoleaf.NewDateTimePicker(&o.PlacedAt)
```

### `Label`, `Required`, `Disabled` {#state}

Sets the visible label, required indicator, or read-only disabled state.

```go check="NewDateTimePicker,Label,Required,Disabled"
tinoleaf.NewDateTimePicker(&o.PlacedAt).Label("Order timestamp").Required()
tinoleaf.NewDateTimePicker(&o.PlacedAt).Disabled()
```

### `Hint`, `Placeholder`, `ColumnSpanFull` {#assist}

Attaches helper copy, placeholder text, or a full-row grid span.

```go check="NewDateTimePicker,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewDateTimePicker(&o.PlacedAt).
	Hint("Formatted using Panel.Timezone.").
	ColumnSpanFull()
```

## Testing {#testing}

```go check="ActingAs,PatchJSON,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/orders/1", map[string]any{
		"placed_at": "2026-12-15T09:30:00+07:00",
	}).
	AssertOK()
```

:::cards
- forms/date-picker | DatePicker | Calendar date picker without time-of-day.
- core-concepts/localization-and-money | Localization, VND and time zones | How `Panel.Timezone` governs timestamps across the panel.
:::
