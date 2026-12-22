---
title: TextInput
navTitle: TextInput
groupTitle: Fields
description: Single-line text input in PHP supporting email, phone, URL, monospace codes, max length, and unit suffixes.
order: 40.1
---

`TextInput::make($name)` binds to a string column on the model. In the browser, the renderer draws the Tino Design System v2 `TextInput` control; empty strings submit as `null` so server-side `Resource::rules()` or database defaults apply cleanly.

:::showcase field-text

## Usage {#usage}

```php check="Form,Section,TextInput,label,placeholder,required,maxLength,mono,hint"
Form::make()->section(
    Section::make('Basic details')
        ->field(
            TextInput::make('name')
                ->label('Product name')
                ->placeholder('Enter bakery item name')
                ->required()
                ->maxLength(160),
        )
        ->field(
            TextInput::make('sku')
                ->label('SKU')
                ->mono()
                ->hint('Uppercase ASCII code, up to 40 characters.')
                ->required()
                ->maxLength(40),
        ),
);
```

## Options {#options}

### `TextInput::make` {#make}

Creates a text input bound to a string column name.

```php check="TextInput"
TextInput::make('name');
```

### `label` {#label}

Sets the visible field label and accessible control name (`aria-label`).

```php check="TextInput,label"
TextInput::make('name')->label('Product name');
```

### `required` {#required}

Marks the control as required in the UI (`aria-required="true"`). Pair with `'required'` in `Resource::rules()`.

```php check="TextInput,required"
TextInput::make('name')->required();
```

### `disabled` {#disabled}

Renders the input as read-only in the browser and instructs the server to ignore submitted values for that field.

```php check="TextInput,disabled"
TextInput::make('sku')->disabled();
```

### `hint` {#hint}

Displays helper text beneath the control, linked via `aria-describedby`.

```php check="TextInput,hint"
TextInput::make('sku')->hint('Format BK-XXXX; keep stable once published.');
```

### `placeholder` {#placeholder}

Sets placeholder text shown while the input is empty.

```php check="TextInput,placeholder"
TextInput::make('name')->placeholder('e.g. Bánh kem dâu 20 cm');
```

### `columnSpanFull` {#column-span-full}

Spans the full row inside a section's multi-column grid.

```php check="TextInput,columnSpanFull"
TextInput::make('name')->columnSpanFull();
```

### `email`, `tel`, `url` {#input-modes}

Switches the HTML input mode to `email`, `tel`, or `url` (`url()` inputs automatically span the full row).

```php check="TextInput,email,tel,url"
$email = TextInput::make('email')->email();
$phone = TextInput::make('phone')->tel();
$website = TextInput::make('website')->url();
```

### `maxLength` and `characterCount` {#max-length}

Sets the maximum Unicode character length and automatically displays a live `{count} / {max_length}` counter in the field header (highlighting overflow without silently truncating pasted text so operators can edit before saving). Call `->characterCount(false)` to hide the counter:

```php check="TextInput,maxLength,characterCount"
TextInput::make('name')->maxLength(120);
TextInput::make('sku')->maxLength(40)->characterCount(false);
```

### `mono` {#mono}

Renders typed text in `JetBrains Mono` for SKUs, order codes, or slugs.

```php check="TextInput,mono"
TextInput::make('sku')->mono();
```

### `suffix` {#suffix}

Renders a fixed unit or suffix at the trailing edge of the input box.

```php check="TextInput,suffix"
TextInput::make('slug')->suffix('.vn');
```

### `default` {#default}

Pre-fills an initial string value on `{path}/{slug}/create`.

```php check="TextInput,default"
TextInput::make('sku')->default('BK-');
```

## Testing {#testing}

Verify the form schema and assert server `422` validation errors with PHPUnit:

```php check="Json,Page,ValidationError"
$schema = $this->actingAs($admin)->getJson('/admin/_schema?page=products/create')->assertOk();
Json::decode(Page::class, $schema->getContent());

$invalid = $this->actingAs($admin)
    ->postJson('/admin/_records/products', ['name' => '', 'sku' => 'BK-0142'])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $invalid->getContent());
```

:::cards
- forms/textarea | Textarea | Multi-line text input with optional character counter.
- forms/validation | Validation | Enforce Laravel Validator rules in `Resource::rules()`.
:::
