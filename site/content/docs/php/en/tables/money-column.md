---
title: MoneyColumn
navTitle: MoneyColumn
groupTitle: Columns
description: Integer minor-unit currency column in PHP, defaulting to VND (390.000 đ / ₫390,000) with full ISO 4217 support.
order: 50.3
---

`MoneyColumn::make($column)` reads an integer column storing amounts in the smallest currency unit so displayed money remains exact. With the default `VND` currency, `390_000` formats as `390.000 đ` in Vietnamese and `₫390,000` in English.

:::showcase column-money

## Usage {#usage}

```php check="MoneyColumn,label,sortable,currency,decimals"
$price = MoneyColumn::make('price')->label('Price')->sortable();

$export = MoneyColumn::make('total')
    ->label('Export')
    ->currency('USD')
    ->decimals(2)
    ->sortable();
```

## Options {#options}

### `MoneyColumn::make` {#make}

Creates a money column bound to an integer column name (defaults to `currency('VND')`, `0` decimals).

```php check="MoneyColumn"
MoneyColumn::make('price');
```

### `currency` {#currency}

Sets the 3-letter uppercase ISO 4217 currency code (`'VND'`, `'USD'`, `'EUR'`).

```php check="MoneyColumn,currency"
MoneyColumn::make('total')->currency('USD');
```

### `decimals` {#decimals}

Sets how many fractional digits the integer minor unit represents (`2` for USD cents so `1599` renders as `$15.99` / `15,99 US$`).

```php check="MoneyColumn,currency,decimals"
MoneyColumn::make('total')->currency('USD')->decimals(2);
```

### `label`, `sortable`, `hideBelow` {#common}

Sets the column header, enables integer sorting, and hides the column below `Breakpoint::Md`, `Breakpoint::Lg`, or `Breakpoint::Xl`.

```php check="MoneyColumn,label,sortable,hideBelow,Breakpoint"
MoneyColumn::make('price')
    ->label('Price')
    ->sortable()
    ->hideBelow(Breakpoint::Md);
```

### `editable` {#editable}

Enables inline currency editing via a controlled `Popover`, inheriting `required`, `min`, `max`, and `disabledWhen` / `visibleWhen` from the matching `MoneyInput` in `Resource::form()` and validating via `Resource::rules($record)`.

```php check="MoneyColumn,label,sortable,editable"
MoneyColumn::make('price')
    ->label('Price')
    ->sortable()
    ->editable();
```

### `sum`, `avg`, `min`, `max`, `summarize` {#summaries}

Enables the Excel-style selection summary bar in the table footer (server-computed across the filtered query when unselected, switching instantly in the browser to ticked rows).

```php check="MoneyColumn,SummaryKind,label,sum,avg,summarize,Avg,Min,Max"
MoneyColumn::make('total')
    ->label('Total')
    ->sum()
    ->avg();

MoneyColumn::make('price')
    ->label('Price')
    ->summarize([SummaryKind::Avg, SummaryKind::Min, SummaryKind::Max]);
```

## Testing {#testing}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?sort=price&dir=asc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/summaries | Selection summary bar | Reconcile Sum and Average across filtered queries or ticked rows in the table footer.
- tables/inline-editing | Inline cell editing | Controlled `Popover` price edits with inline `422` validation.
- forms/money-input | MoneyInput | IME-safe integer currency input for PHP forms.
- core-concepts/localization-and-money | Localization, VND and time zones | Minor-unit integer money rules across `schema/v1`.
:::
