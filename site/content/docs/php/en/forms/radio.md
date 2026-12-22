---
title: Radio
navTitle: Radio
groupTitle: Fields
description: Single-choice vertical radio list, Tino UI RadioCards, or compact ChoiceButtons with icons and semantic colors in PHP.
order: 40.83
---

`Radio::make($name)` lets users pick one value while seeing every option up front. Call `->cards()` to render Tino Design System `RadioCards` (automatically spanning full width in a multi-column form), call `->buttons()` to render compact `ChoiceButtons` with optional icons and semantic colors (`1..6` options), or omit both for a vertical radiogroup with Arrow and `Space` keyboard support.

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

### `buttons`, `optionButton`, `icons`, and `colors` {#buttons}

Call `->buttons()` to render `1..6` choices as Tino Design System `ChoiceButtons` with optional `Icon` and semantic `Color` accents (mutually exclusive with `->cards()`, verified by `Panel::check()` at boot while keeping identical server choice validation). Add options inline via `->optionButton(..)` or attach `->icons([..])->colors([..])` maps:

```php check="Radio,buttons,optionButton,options,icons,colors,Icon,Color"
$display = Radio::make('display')
    ->buttons()
    ->optionButton('buttons', 'Buttons', Icon::Blocks, Color::Info)
    ->optionButton('dropdown', 'Dropdown', Icon::List, Color::Neutral)
    ->optionButton('swatch', 'Swatches', Icon::Tag, Color::Warning);

$mode = Radio::make('display_mode')
    ->buttons()
    ->options([
        'featured' => 'Featured',
        'standard' => 'Standard',
    ])
    ->icons([
        'featured' => Icon::Crown,
        'standard' => Icon::Cube,
    ])
    ->colors([
        'featured' => Color::Warning,
        'standard' => Color::Neutral,
    ]);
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
