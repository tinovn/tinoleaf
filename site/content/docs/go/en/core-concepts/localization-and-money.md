---
title: Languages, money and time zones
navTitle: Languages and money
description: Configure Vietnamese and English panel locales, integer minor-unit VND money, and Asia/Ho_Chi_Minh time zone formatting in Go.
order: 21
---

Tinoleaf for Go defaults to Vietnamese (`tinoleaf.Vi`), `VND` currency, and the `Asia/Ho_Chi_Minh` time zone, with built-in support for English (`tinoleaf.En`) and any ISO 4217 currency.

## Panel locale and user switching {#panel-locale}

Configure the panel's default language and IANA time zone on `NewPanel`:

```go file="admin/panel.go" check="NewPanel,Vi,Locale,Timezone"
tinoleaf.NewPanel[models.User]("admin").
	Locale(tinoleaf.Vi).
	Timezone("Asia/Ho_Chi_Minh")
```

- **Server messages:** Tinoleaf uses `Panel.Locale` for sign-in validation errors, relationship validation errors, bulk-delete notifications, and stat trend badges (`+12,1%` in `tinoleaf.Vi`, `+12.1%` in `tinoleaf.En`).
- **Browser switcher:** administrators can switch between Vietnamese and English in the panel UI; their choice persists in the browser while your declared resource, column, and field labels render as written.
- **Generator language:** `tinoleaf:install` and `make:tinoleaf-resource` accept `--lang=vi` (default) or `--lang=en` for generated comments and validation messages.

## Integer money and VND defaults {#integer-money}

`NewMoneyColumn` and `NewMoneyInput` constrain their generic type parameter to `IntegerValue` (signed/unsigned Go integers and integer pointers) and exchange exact integers in JSON:

- **VND by default:** amounts represent đồng (`Decimals` unset / `0`), formatted by the renderer as `390.000 đ` in Vietnamese and `₫390,000` in English. `NewMoneyInput` defaults `Min` to `0` so negative prices are rejected unless you call `.Min(-...)`.
- **Other ISO 4217 currencies:** store amounts in the smallest currency unit (such as cents for `USD`) and call `.Currency("USD").Decimals(2)`:

```go check="NewMoneyColumn,NewMoneyInput,Currency,Decimals,Min"
tinoleaf.NewMoneyColumn(&o.Total).Currency("USD").Decimals(2)
tinoleaf.NewMoneyInput(&o.Total).Currency("USD").Decimals(2).Min(0)
```

## Time zones and temporal fields {#timezones}

- **Panel time zone:** `.Timezone("Asia/Ho_Chi_Minh")` (default) sets both the renderer's display time zone and the `*time.Location` passed to `WidgetContext.Timezone` so dashboard monthly comparisons align with the dates shown in tables.
- **Dates vs timestamps:** `NewDateColumn` inspects `TemporalValue` at compile/setup time—selecting `"date"` (`YYYY-MM-DD`) for `date.Date` / `*date.Date` and `"datetime"` (RFC 3339) for `time.Time` / `*time.Time`. On forms, use `NewDatePicker` for `date.Date` and `NewDateTimePicker` for `time.Time`.

:::cards
- tables/columns | Columns | Format money, numbers, badges, and dates in Go tables.
- forms/fields | Fields | Configure `NewMoneyInput`, `NewDatePicker`, and `NewDateTimePicker`.
:::
