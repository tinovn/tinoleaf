---
title: JsonInput & JsonEntry
navTitle: JsonInput & JsonEntry
groupTitle: Fields
description: PHP JSON form field JsonInput and read-only infolist entry JsonEntry with locale-aware syntax errors, a 65536-byte cap, and 2-space pretty formatting.
order: 40.86
---

`JsonInput::make($name)` edits structured JSON values on create/edit forms and custom action dialogs, while `JsonEntry::make($column)` displays JSON read-only on infolist view pages. Both work consistently across SQLite, PostgreSQL, and MySQL / MariaDB.

## Form usage (`JsonInput`) {#json-input}

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="JsonInput,label,hint,rows,columnSpanFull"
JsonInput::make('specs')
    ->label('Technical specifications')
    ->hint('JSON format: weight, diameter, storage guide.')
    ->rows(8)
    ->columnSpanFull();
```

## Infolist usage (`JsonEntry`) {#json-entry}

`JsonEntry` is also the standard way to render a `Repeater` column on a read-only view page (there is no separate repeater entry):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="JsonEntry,label,placeholder,columnSpanFull"
JsonEntry::make('specs')
    ->label('Technical specifications')
    ->placeholder('Not set')
    ->columnSpanFull();

JsonEntry::make('option_groups')
    ->label('Option groups')
    ->placeholder('No option groups')
    ->columnSpanFull();
```

## Supported column types {#supported-column-types}

`JsonInput::make($name)` and `JsonEntry::make($column)` work with both `json`/`jsonb` columns and `text` columns storing JSON strings on Eloquent models (cast to `'array'` or plain strings). Inside custom action dialogs, use `JsonInput::make('payload')` directly.

## Options {#options}

### `rows` {#rows}

Sets the editor height in lines (`4..30`, default `8`; `Panel::check()` refuses values outside that range at startup).

```php check="JsonInput,label,rows"
JsonInput::make('specs')
    ->label('Technical specifications')
    ->rows(8);
```

### `default` {#default}

Sets a default JSON string for create forms (`JsonInput::default` parses it immediately and throws if invalid).

```php check="JsonInput,default"
JsonInput::make('specs')->default('{}');
```

### `placeholder` on `JsonEntry` {#placeholder}

Sets the fallback text displayed on the view page when the column is `null`.

```php check="JsonEntry,label,placeholder"
JsonEntry::make('specs')
    ->label('Technical specifications')
    ->placeholder('Not set');
```

## Validation, size limit, and formatting {#validation-and-formatting}

- **Reading (`_records/{resource}/{key}` and `_infolist/{resource}/{key}`):** the server returns the JSON value formatted with 2-space indentation (`JsonInput::format(...)`); `null` stays `null`.
- **Empty input on save:** an empty or whitespace-only string is treated as empty (`null`), triggering `'required'` in `Resource::rules()` when declared.
- **Invalid JSON syntax:** returns `422` keyed to the field in `Panel::locale`.
- **Size limit:** capped at `65536` bytes (`JsonInput::MAX_BYTES`); larger payloads return `422` (`"JSON content may not exceed 65536 bytes."`).
- **Compact storage:** before running `Validator`, the server parses and serializes compact JSON via `JsonInput::compact(...)` instead of storing raw user whitespace.

## Testing {#testing}

```php check="Json,ValidationError"
$response = $this->actingAs($admin)
    ->postJson('/admin/_records/products', [
        'name' => 'Cake',
        'specs' => '{bad',
    ])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $response->getContent());
```

:::cards
- forms/repeater | Repeater | Structured lists up to 2 levels deep, displayed read-only with `JsonEntry`.
- forms/fields | Fields | Review all fifteen field builders, `visibleWhen`, and `disabledWhen`.
- infolists | Infolists | Organize read-only detail pages with all eight entry builders.
:::
