---
title: MoneyInput
navTitle: MoneyInput
groupTitle: Fields
description: IME-safe integer currency input in PHP defaulting to VND (min 0) with full ISO 4217 minor-unit support.
order: 40.6
---

`MoneyInput::make($name)` binds to an integer column storing amounts in the **smallest currency unit** so monetary values never suffer from floating-point rounding. It defaults to `currency('VND')`, `0` decimals, and `min(0)`.

:::showcase field-money

## Usage {#usage}

```php check="MoneyInput,label,min,max,required,currency,decimals,default"
$vndPrice = MoneyInput::make('price')
    ->label('Price')
    ->min(0)
    ->max(500_000_000)
    ->required();

$usdPrice = MoneyInput::make('total')
    ->label('Export price')
    ->currency('USD')
    ->decimals(2)
    ->default(1999);
```

## Options {#options}

### `MoneyInput::make` {#make}

Creates a money input bound to an integer column name (defaults to `'VND'`, `0` decimals, `min(0)`).

```php check="MoneyInput"
MoneyInput::make('price');
```

### `currency` {#currency}

Sets the 3-letter uppercase ISO 4217 currency code (`'VND'`, `'USD'`, `'EUR'`).

```php check="MoneyInput,currency"
MoneyInput::make('total')->currency('USD');
```

### `decimals` {#decimals}

Sets how many fractional digits the integer minor unit represents (`0` for VND; `2` for USD cents so `1999` displays as `19.99` / `19,99`).

```php check="MoneyInput,currency,decimals"
MoneyInput::make('total')->currency('USD')->decimals(2);
```

### `min`, `max` {#bounds}

Sets `int` minimum and maximum minor-unit bounds (`MoneyInput` defaults to `min(0)`; call `->min(-100_000_000)` when negative refund adjustments are needed).

```php check="MoneyInput,min,max"
MoneyInput::make('price')->min(0)->max(100_000_000);
```

### `default` {#default}

Pre-fills a default `int` minor-unit amount on `{path}/{slug}/create`.

```php check="MoneyInput,default"
MoneyInput::make('price')->default(45_000);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Supports every shared Tinoleaf PHP form field modifier.

```php check="MoneyInput,label,required,disabled,hint,placeholder,columnSpanFull"
MoneyInput::make('price')
    ->label('Retail price')
    ->hint('Integer VND amount, VAT included.')
    ->required();
```

## Testing {#testing}

```php check="Json,ValidationError"
$response = $this->actingAs($admin)
    ->postJson('/admin/_records/products', [
        'name' => 'Cake',
        'sku' => 'BK-0999',
        'price' => -1,
        'category_id' => 1,
    ])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $response->getContent());
```

:::cards
- tables/money-column | MoneyColumn | Formatted currency column (`390.000 đ` / `₫390,000`) in PHP list tables.
- core-concepts/localization-and-money | Localization, VND and time zones | Minor-unit integer money rules across `schema/v1`.
:::
