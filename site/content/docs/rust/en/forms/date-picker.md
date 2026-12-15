---
title: DatePicker
navTitle: DatePicker
groupTitle: Fields
description: Timezone-free YYYY-MM-DD calendar input for DateValue (jiff::civil::Date) columns in Rust.
order: 40.7
---

`DatePicker` binds to any `DateValue` column (`jiff::civil::Date` or `Option<jiff::civil::Date>`). Values travel across `schema/v1` JSON as exact `YYYY-MM-DD` strings (or `null` when cleared) with zero browser timezone shifting.

:::showcase field-date

## Usage {#usage}

```rust check="DatePicker,make,label,hint,required"
DatePicker::make(Promotion::starts_on)
    .label("Start date")
    .hint("Evaluated as a calendar day without timezone offset.")
    .required()
```

## Options {#options}

### `make` {#make}

Creates a date picker bound to a `jiff::civil::Date` or `Option<jiff::civil::Date>` column (passing `Timestamp` fails `cargo build` so you use `DateTimePicker` instead).

```rust check="DatePicker,make"
DatePicker::make(Promotion::starts_on)
```

### `label`, `required`, `disabled` {#state}

Sets the visible label, required indicator, or read-only disabled state.

```rust check="DatePicker,make,label,required,disabled"
DatePicker::make(Promotion::starts_on).label("Effective date").required();
DatePicker::make(Promotion::ends_on).disabled();
```

### `hint`, `placeholder`, `column_span_full` {#assist}

Attaches helper copy, placeholder text, or a full-row grid span.

```rust check="DatePicker,make,hint,placeholder,column_span_full"
DatePicker::make(Promotion::starts_on)
    .placeholder("YYYY-MM-DD")
    .hint("ISO 8601 calendar date.")
    .column_span_full()
```

## Testing {#testing}

```rust check="patch,acting_as,json,assert_ok"
app.patch("/admin/_records/promotions/1")
    .acting_as(&admin)
    .json(serde_json::json!({ "starts_on": "2026-12-20" }))
    .await
    .assert_ok();
```

:::cards
- forms/date-time-picker | DateTimePicker | Date and wall-clock time input in the panel timezone.
- tables/date-column | DateColumn | Formatted `<time>` column for dates and timestamps.
:::
