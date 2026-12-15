---
title: Languages, money and time zones
navTitle: Languages and money
description: Configure Vietnamese and English panel locales, integer minor-unit VND money, and Asia/Ho_Chi_Minh time zone formatting in Rust.
order: 21
---

Tinoleaf defaults to Vietnamese (`Locale::Vi`), `VND` currency, and the `Asia/Ho_Chi_Minh` time zone out of the box, while supporting English (`Locale::En`) and any ISO 4217 currency.

## Panel locale and user switching {#panel-locale}

Set the panel's default language with `.locale(Locale::Vi)` or `.locale(Locale::En)`:

```rust file="src/admin/mod.rs" check="Panel,Locale,Vi,timezone"
Panel::make("admin")
    .locale(Locale::Vi)
    .timezone("Asia/Ho_Chi_Minh")
```

- **Server messages:** Tinoleaf uses the panel's `Locale` for its own responses (sign-in validation errors, relationship selection errors, and bulk-delete notifications) and for trend formatting (`+12,1%` in `Locale::Vi`, `+12.1%` in `Locale::En`).
- **Browser switcher:** signed-in users can switch between Vietnamese and English inside the panel UI; their preference is stored in the browser while your own resource, column, and field labels display as written.
- **Generator language:** `tinoleaf:install` and `make:tinoleaf-resource` accept `--lang vi` (default) or `--lang en` to write comments and validation messages in your preferred language.

## Integer money and VND defaults {#integer-money}

`MoneyColumn` and `MoneyInput` accept only integer model columns (`IntegerValue`: signed or unsigned integers, plus `Option<T>`) and exchange exact integer values in JSON:

- **VND by default:** amounts represent đồng (`decimals` omitted / `0`), formatted by the renderer as `390.000 đ` in Vietnamese and `₫390,000` in English. `MoneyInput::make` defaults to `.min(0)` so negative prices are rejected unless you explicitly call `.min(-...)` (for example on refund adjustments).
- **Other ISO 4217 currencies:** store amounts in the currency's smallest unit (such as cents for `USD`) and configure `.currency("USD").decimals(2)` on both the column and input:

```rust check="MoneyColumn,MoneyInput,currency,decimals,min"
MoneyColumn::make(Order::total).currency("USD").decimals(2)
MoneyInput::make(Order::total).currency("USD").decimals(2).min(0)
```

## Time zones and temporal columns {#timezones}

- **Panel time zone:** `.timezone("Asia/Ho_Chi_Minh")` (the default) tells the renderer which IANA time zone to display timestamps in and passes that same zone into `WidgetContext.timezone` so dashboard "this month" calculations match what administrators see on screen.
- **Dates vs timestamps:** `DateColumn::make` automatically selects `"date"` formatting (`YYYY-MM-DD`) for `civil::Date` columns and `"datetime"` formatting (RFC 3339 with offset) for `Timestamp` columns. On forms, pair `civil::Date` with `DatePicker` and `Timestamp` with `DateTimePicker`.

:::cards
- tables/columns | Columns | Format money, numbers, badges, and dates in tables.
- forms/fields | Fields | Configure `MoneyInput`, `DatePicker`, and `DateTimePicker` options.
:::
