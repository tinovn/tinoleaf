---
title: Localization, currency, and timezone
navTitle: Localization & money
description: Configure Vietnamese and English locales, integer VND currency, and the Asia/Ho_Chi_Minh timezone in Tinoleaf PHP.
order: 21
---

Tinoleaf PHP defaults to Vietnamese (`Locale::Vi`), `VND` currency, and the `Asia/Ho_Chi_Minh` timezone, with English (`Locale::En`) and any ISO 4217 currency supported out of the box.

## Panel locale and browser switching {#panel-locale}

Set the default locale and IANA timezone on `Panel`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel,Locale"
$panel
    ->id('admin')
    ->locale(Locale::Vi)
    ->timezone('Asia/Ho_Chi_Minh');
```

- **Server-side messages:** Tinoleaf uses the panel's `Locale` for sign-in errors, out-of-scope relationship errors, bulk-delete summaries, default Laravel `Validator` messages, and dashboard trend chips (`+12,1%` in `Locale::Vi`, `+12.1%` in `Locale::En`).
- **In-browser switching:** users can toggle Vietnamese and English in the top bar; the browser persists the preference while resource, column, and field labels stay exactly as declared.
- **Generator language:** `php artisan tinoleaf:install` and `php artisan make:tinoleaf-resource` accept `--lang=vi` (default) or `--lang=en`.

## Integer money and VND defaults {#integer-money}

`MoneyColumn`, `MoneyEntry`, and `MoneyInput` store and exchange amounts as **integers** (`int`) in the smallest currency unit:

- **VND by default:** stored in whole đồng (`decimals` omitted / `0`), rendered as `390.000 đ` in Vietnamese and `₫390,000` in English. `MoneyInput` defaults to `min(0)` so negative amounts require an explicit `->min(-...)`.
- **Other ISO 4217 currencies:** store minor units (such as US cents) and call `->currency('USD')->decimals(2)`:

```php check="MoneyColumn,MoneyInput"
MoneyColumn::make('total')->currency('USD')->decimals(2);
MoneyInput::make('total')->currency('USD')->decimals(2)->min(0);
```

## Timezone and temporal fields {#timezone}

- **Panel timezone:** `->timezone('Asia/Ho_Chi_Minh')` (default) controls how the renderer formats dates and passes the matching `CarbonTimeZone` into `WidgetContext::$timezone` and `ActionContext::$timezone`.
- **Date vs datetime:** `DateColumn` and `DateEntry` default to `"datetime"` (RFC 3339, or infer `"date"` when the Eloquent model casts the column as `'date'` / `'immutable_date'`); call `->date()` for calendar dates (`YYYY-MM-DD`) or `->datetime()` for full timestamps. Use `DatePicker` and `DateTimePicker` on forms.

:::cards
- tables/columns | Columns | Formatting money, numbers, badges, and dates in PHP.
- forms/fields | Fields | Detailed configuration for `MoneyInput`, `DatePicker`, and `DateTimePicker`.
:::
