---
title: CheckboxList
navTitle: CheckboxList
groupTitle: Fields
description: Multi-choice checklist builder in PHP with 1–3 responsive columns, per-option helper descriptions, and a Select all toggle.
order: 40.82
---

`CheckboxList::make($name)` displays every option directly on the form so operators can scan and toggle multiple items quickly. It spans full width by default inside a multi-column form grid, supports 1–3 responsive columns, arrow-key focus navigation, and an optional "Select all / Deselect all" toggle.

:::showcase field-checkbox-list

## Usage {#usage}

```php check="CheckboxList,label,optionWithDescription,columns,bulkToggleable,minItems,maxItems,default"
$channels = CheckboxList::make('channels')
    ->label('Sales channels')
    ->optionWithDescription('web', 'Storefront website', 'Same-day online delivery')
    ->optionWithDescription('pos', 'Bakery counter', 'Sold directly at the counter')
    ->optionWithDescription('delivery', 'Delivery apps', 'Synced to courier partner menus')
    ->columns(2)
    ->bulkToggleable()
    ->minItems(1)
    ->maxItems(3)
    ->default(['web', 'pos']);
```

## Options {#options}

### `CheckboxList::make` {#make}

Creates a checklist bound to a JSON string-array column name.

```php check="CheckboxList"
CheckboxList::make('channels');
```

### `option`, `optionWithDescription`, and `options` {#options}

Appends options with or without descriptions, or passes an array of `Choice` / `ChoiceWithDescription` instances / associative entries to `->options([...])`. Boot validation requires at least one option.

```php check="CheckboxList,option,optionWithDescription"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Counter');

CheckboxList::make('channels')
    ->optionWithDescription('web', 'Storefront website', 'Same-day online delivery')
    ->optionWithDescription('pos', 'Bakery counter', 'Sold directly at the counter');
```

### `columns` {#columns}

Lays out the checklist in `1`, `2`, or `3` columns on wider screens (collapsing cleanly on mobile). Values outside `1..3` fail panel boot checks.

```php check="CheckboxList,option,columns"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Counter')
    ->columns(2);
```

### `bulkToggleable` {#bulk-toggleable}

Displays a "Select all / Deselect all" toggle above the checklist.

```php check="CheckboxList,option,bulkToggleable"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Counter')
    ->bulkToggleable();
```

### `minItems`, `maxItems`, and `default` {#bounds}

Caps checked items within `1..100` and pre-selects an array of values on `{path}/{slug}/create`.

```php check="CheckboxList,option,minItems,maxItems,default"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Counter')
    ->minItems(1)
    ->maxItems(2)
    ->default(['web']);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Supports every shared Tinoleaf PHP form field modifier.

```php check="CheckboxList,option,label,required,disabled,hint,columnSpanFull"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Counter')
    ->label('Sales channels')
    ->hint('Pick at least one channel where customers can order.')
    ->required()
    ->columnSpanFull();
```

## Testing {#testing}

Construct a multi-column checklist with bulk toggling:

```php check="CheckboxList,option,columns,bulkToggleable,toSchema"
$schema = CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Counter')
    ->columns(2)
    ->bulkToggleable()
    ->toSchema();
```

:::cards
- forms/multi-select | MultiSelect | Compact multi-value picker for longer lists or remote search.
- forms/radio | Radio | Single-choice vertical radio group or RadioCards.
:::
