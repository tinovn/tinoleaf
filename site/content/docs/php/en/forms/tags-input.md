---
title: TagsInput
navTitle: TagsInput
groupTitle: Fields
description: Free-text tags input builder in PHP paired with ChipSelect suggestions, Vietnamese IME safety, and per-tag length caps.
order: 40.84
---

`TagsInput::make($name)` stores free-form string lists in a JSON array column (cast to `'array'` on the Eloquent model). Operators can toggle quick-pick suggestions rendered with Tino UI `ChipSelect` or type custom tags confirmed with `Enter` or `,` (guarded against premature commits while an IME is composing) and remove the last tag with `Backspace`.

:::showcase field-tags

## Usage {#usage}

```php check="TagsInput,label,suggestions,maxItems,maxTagLength,default"
$options = TagsInput::make('options')
    ->label('Serving options')
    ->suggestions('Message', 'Candles', 'Gift box', 'Express delivery')
    ->maxItems(6)
    ->maxTagLength(32)
    ->default(['Message', 'Candles']);
```

## Options {#options}

### `TagsInput::make` {#make}

Creates a tags field bound to a JSON string-array column name.

```php check="TagsInput"
TagsInput::make('options');
```

### `suggestions` {#suggestions}

Renders clickable `ChipSelect` suggestions beneath the tag box so operators can toggle common values while preserving custom tags.

```php check="TagsInput,suggestions"
TagsInput::make('options')->suggestions('Message', 'Candles', 'Gift box', 'Express delivery');
```

### `maxItems` and `maxTagLength` {#bounds}

Caps the tag count (`1..100`) and each tag's Unicode character length (`>= 1`). Keep these aligned with `'array', 'max:6'` and `'options.*' => ['required', 'string', 'max:32']` inside `Resource::rules()`.

```php check="TagsInput,maxItems,maxTagLength"
TagsInput::make('options')->maxItems(6)->maxTagLength(32);
```

### `default` {#default}

Pre-populates an array of tags on `{path}/{slug}/create`.

```php check="TagsInput,default"
TagsInput::make('options')->default(['Message', 'Candles']);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Supports every shared Tinoleaf PHP form field modifier (`TagsInput` spans full width by default in a multi-column form).

```php check="TagsInput,label,required,disabled,hint,placeholder,columnSpanFull"
TagsInput::make('options')
    ->label('Serving options')
    ->placeholder('Type an option and press Enter')
    ->hint('Up to 6 tags, 32 characters each.')
    ->required()
    ->columnSpanFull();
```

## Testing {#testing}

Verify the emitted schema with tag count and per-tag character bounds:

```php check="TagsInput,suggestions,maxItems,maxTagLength,toSchema"
$schema = TagsInput::make('options')
    ->suggestions('Message', 'Candles')
    ->maxItems(6)
    ->maxTagLength(32)
    ->toSchema();
```

:::cards
- forms/multi-select | MultiSelect | Use when values must come from fixed choices or a related resource.
- forms/validation | Validation | Align server-side `Resource::rules()` with form field bounds.
:::
