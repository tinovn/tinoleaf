---
title: Radio
navTitle: Radio
groupTitle: Fields
description: Single-choice vertical radio list or Tino UI RadioCards builder in PHP with per-option descriptions.
order: 40.83
---

`Radio::make($name)` lets users pick one value while seeing every option and its explanation up front. Call `->cards()` to render Tino Design System `RadioCards` (automatically spanning full width in a multi-column form), or omit it for a vertical radiogroup with Arrow and `Space` keyboard support.

:::showcase field-radio

## Usage {#usage}

```php check="Radio,label,optionWithDescription,cards,default,required"
$tier = Radio::make('tier')
    ->label('Customer tier')
    ->optionWithDescription('regular', 'Regular', 'Standard 1% loyalty points')
    ->optionWithDescription('vip', 'VIP', 'Birthday gift and free nearby delivery')
    ->optionWithDescription('new', 'New', 'Registered within the last 30 days')
    ->cards()
    ->default('regular')
    ->required();
```

## Options {#options}

### `Radio::make` {#make}

Creates a radio field bound to any single-value column name (just like `Select`).

```php check="Radio"
Radio::make('tier');
```

### `option`, `optionWithDescription`, and `options` {#options}

Adds single-choice options with or without helper descriptions, or passes an array of `Choice` / `ChoiceWithDescription` instances / associative entries to `->options([...])`. Boot validation requires at least one option.

```php check="Radio,option,optionWithDescription"
Radio::make('tier')
    ->option('regular', 'Regular')
    ->option('vip', 'VIP');

Radio::make('tier')
    ->optionWithDescription('regular', 'Regular', 'Standard 1% loyalty points')
    ->optionWithDescription('vip', 'VIP', 'Birthday gift and free nearby delivery');
```

### `cards` {#cards}

Renders the choices as Tino Design System `RadioCards` and spans full width automatically in a multi-column form.

```php check="Radio,optionWithDescription,cards"
Radio::make('tier')
    ->optionWithDescription('regular', 'Regular', 'Standard 1% loyalty points')
    ->optionWithDescription('vip', 'VIP', 'Birthday gift and free nearby delivery')
    ->cards();
```

### `default` {#default}

Pre-selects a string option key on `{path}/{slug}/create`.

```php check="Radio,option,default"
Radio::make('tier')
    ->option('regular', 'Regular')
    ->option('vip', 'VIP')
    ->default('regular');
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Supports every shared Tinoleaf PHP form field modifier.

```php check="Radio,option,label,required,disabled,hint,columnSpanFull"
Radio::make('tier')
    ->option('regular', 'Regular')
    ->option('vip', 'VIP')
    ->label('Customer tier')
    ->hint('Applied automatically to future orders.')
    ->required()
    ->columnSpanFull();
```

## Testing {#testing}

Build a card-styled `Radio` field:

```php check="Radio,option,cards,required,toSchema"
$schema = Radio::make('tier')
    ->option('regular', 'Regular')
    ->option('vip', 'VIP')
    ->cards()
    ->required()
    ->toSchema();
```

:::cards
- forms/select | Select | Use a compact dropdown for long lists or remote relationships.
- forms/checkbox-list | CheckboxList | Use a checklist when multiple options may be picked together.
:::
