---
title: Textarea
navTitle: Textarea
groupTitle: Fields
description: Full-width multi-line text input in PHP with an automatic live character counter when maxLength is set.
order: 40.2
---

`Textarea::make($name)` binds to a long text column, spans the full row inside a section grid, and automatically displays a live character counter whenever `->maxLength(..)` is configured.

:::showcase field-textarea

## Usage {#usage}

```php check="Textarea,label,placeholder,hint,rows,maxLength"
Textarea::make('description')
    ->label('Description')
    ->placeholder('Ingredients, flavor notes, and storage tips...')
    ->hint('Displayed on the storefront product detail page.')
    ->rows(4)
    ->maxLength(10_000);
```

## Options {#options}

### `Textarea::make` {#make}

Creates a multi-line textarea bound to a string column name.

```php check="Textarea"
Textarea::make('description');
```

### `label`, `required`, `disabled` {#state}

Configures the visible label, required indicator, or read-only disabled state.

```php check="Textarea,label,required,disabled"
Textarea::make('note')->label('Order notes')->required();
Textarea::make('note')->disabled();
```

### `hint`, `placeholder`, `columnSpanFull` {#assist}

Adds accessible helper text, empty placeholder copy, or an explicit full-width span.

```php check="Textarea,hint,placeholder,columnSpanFull"
Textarea::make('description')
    ->placeholder('Write a description...')
    ->hint('Up to 500 characters.')
    ->columnSpanFull();
```

### `rows` {#rows}

Sets the visible height in text rows (defaults to `4`).

```php check="Textarea,rows"
Textarea::make('description')->rows(6);
```

### `maxLength` and `characterCount` {#max-length}

Sets the maximum Unicode character count and enables the live `{count} / {max_length}` code-point counter by default. Call `->characterCount(false)` to hide the counter:

```php check="Textarea,maxLength,characterCount"
Textarea::make('description')->maxLength(500);
Textarea::make('note')->maxLength(300)->characterCount(false);
```

### `default` {#default}

Pre-fills default text on the create form.

```php check="Textarea,default"
Textarea::make('note')->default('Deliver during business hours.');
```

## Testing {#testing}

```php check="Json,Saved"
$response = $this->actingAs($admin)
    ->patchJson('/admin/_records/products/1', ['description' => 'Baked fresh every morning.'])
    ->assertOk();
Json::decode(Saved::class, $response->getContent());
```

:::cards
- forms/text-input | TextInput | Single-line text input for names, emails, SKUs, and URLs.
- forms/section | Section | Group `TextInput` and `Textarea` inside a titled main section.
:::
