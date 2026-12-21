---
title: NumberInput
navTitle: NumberInput
groupTitle: Fields
description: Locale-aware integer and decimal input in PHP supporting min/max bounds, step, suffix, and default.
order: 40.5
---

`NumberInput::make($name)` binds to an integer or floating-point column on the model. The renderer formats group and decimal separators according to the panel language (`1.500,5` in `Locale::Vi`, `1,500.5` in `Locale::En`) and blocks `-` when `->min(0)` is non-negative.

:::showcase field-number

## Usage {#usage}

```php check="NumberInput,label,min,max,step,suffix,default"
NumberInput::make('stock')
    ->label('Stock')
    ->min(0)
    ->max(10_000)
    ->step(1)
    ->suffix('pcs')
    ->default(0);
```

## Options {#options}

### `NumberInput::make` {#make}

Creates a numeric input bound to an integer or floating-point column name.

```php check="NumberInput"
NumberInput::make('stock');
```

### `min`, `max` {#bounds}

Sets lower and upper `int|float` bounds (passing `NAN` or `INF` throws immediately at setup).

```php check="NumberInput,min,max"
NumberInput::make('stock')->min(0)->max(10_000);
```

### `step` {#step}

Sets the numeric step granularity (`1` for whole items, `0.5` for decimal weights).

```php check="NumberInput,step"
NumberInput::make('stock')->step(1);
```

### `suffix` {#suffix}

Renders a unit label (`'pcs'`, `'kg'`, `'%'`) inside the trailing edge of the input.

```php check="NumberInput,suffix"
NumberInput::make('stock')->suffix('pcs');
```

### `default` {#default}

Pre-fills a default numeric value on `{path}/{slug}/create`.

```php check="NumberInput,default"
NumberInput::make('stock')->default(0);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Supports every shared Tinoleaf PHP form field modifier.

```php check="NumberInput,label,required,disabled,hint,placeholder,columnSpanFull"
NumberInput::make('stock')
    ->label('Available stock')
    ->hint('Below 10 triggers the low-stock KPI on the dashboard.')
    ->required();
```

## Testing {#testing}

```php check="Json,ValidationError"
$response = $this->actingAs($admin)
    ->postJson('/admin/_records/products', [
        'name' => 'Cake',
        'sku' => 'BK-0999',
        'price' => 50_000,
        'stock' => -1,
        'category_id' => 1,
    ])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $response->getContent());
```

:::cards
- forms/money-input | MoneyInput | Minor-unit integer money input defaulting to VND.
- tables/number-column | NumberColumn | Right-aligned tabular numeric column for PHP list tables.
:::
