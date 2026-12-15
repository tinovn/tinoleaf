---
title: DateTimePicker
navTitle: DateTimePicker
groupTitle: Fields
description: Wall-clock date-time input for DateTimeValue (jiff::Timestamp) columns in Rust, converting in the panel timezone to RFC 3339 strings.
order: 40.8
---

`DateTimePicker` binds to any `DateTimeValue` column (`jiff::Timestamp` or `Option<jiff::Timestamp>`). The renderer presents wall-clock time in `Panel::timezone` (default `Asia/Ho_Chi_Minh`) and emits RFC 3339 strings carrying the panel's offset (such as `"2026-12-15T09:30:00+07:00"`), independent of the operator's local OS timezone.

:::showcase field-datetime

## Usage {#usage}

```rust check="DateTimePicker,make,label,hint,required"
DateTimePicker::make(Order::placed_at)
    .label("Placed at")
    .hint("Shown in Asia/Ho_Chi_Minh panel time.")
    .required()
```

## Options {#options}

### `make` {#make}

Creates a date-time input bound to a `jiff::Timestamp` or `Option<jiff::Timestamp>` column.

```rust check="DateTimePicker,make"
DateTimePicker::make(Order::placed_at)
```

### `label`, `required`, `disabled` {#state}

Sets the visible label, required indicator, or read-only disabled state.

```rust check="DateTimePicker,make,label,required,disabled"
DateTimePicker::make(Order::placed_at).label("Order timestamp").required();
DateTimePicker::make(Order::placed_at).disabled();
```

### `hint`, `placeholder`, `column_span_full` {#assist}

Attaches helper copy, placeholder text, or a full-row grid span.

```rust check="DateTimePicker,make,hint,placeholder,column_span_full"
DateTimePicker::make(Order::placed_at)
    .hint("Formatted using Panel::timezone.")
    .column_span_full()
```

## Testing {#testing}

```rust check="patch,acting_as,json,assert_ok"
app.patch("/admin/_records/orders/1")
    .acting_as(&admin)
    .json(serde_json::json!({ "placed_at": "2026-12-15T09:30:00+07:00" }))
    .await
    .assert_ok();
```

:::cards
- forms/date-picker | DatePicker | Calendar date picker without time-of-day.
- core-concepts/localization-and-money | Localization, VND and time zones | How `Panel::timezone` governs timestamps across the panel.
:::
