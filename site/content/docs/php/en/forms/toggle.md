---
title: Toggle
navTitle: Toggle
groupTitle: Fields
description: Boolean switch in PHP rendered as a full-width horizontal FieldRow with label, hint, and accessible Switch.
order: 40.4
---

`Toggle::make($name)` binds to a boolean column on the Eloquent model. The renderer draws a horizontal `FieldRow` (label and hint on the left, `Switch` on the right, spanning the full grid row) so clicking the label toggles the control directly.

:::showcase field-toggle

## Usage {#usage}

```php check="Toggle,label,hint,default"
Toggle::make('is_visible')
    ->label('Visible in the shop')
    ->hint('Turn off to hide this bakery item without deleting it.')
    ->default(true);
```

## Options {#options}

### `Toggle::make` {#make}

Creates a switch bound to a boolean column name.

```php check="Toggle"
Toggle::make('is_visible');
```

### `default` {#default}

Sets the initial boolean state (`true` or `false`) on `{path}/{slug}/create`.

```php check="Toggle,default"
Toggle::make('is_visible')->default(true);
```

### `label`, `hint`, `disabled`, `required`, `placeholder`, `columnSpanFull` {#common}

Configures the label, helper text below the label, read-only state, and explicit full-row span.

```php check="Toggle,label,hint,disabled,required,placeholder,columnSpanFull"
Toggle::make('is_visible')
    ->label('Published')
    ->hint('Takes effect immediately upon saving.')
    ->columnSpanFull();
```

## Testing {#testing}

```php check="Json,Saved"
$response = $this->actingAs($admin)
    ->patchJson('/admin/_records/products/1', ['is_visible' => false])
    ->assertOk();
Json::decode(Saved::class, $response->getContent());
```

:::cards
- tables/toggle-column | ToggleColumn | Read-only boolean switch column in PHP list tables.
- tables/ternary-filter | TernaryFilter | Three-state All / True / False filter for boolean fields.
:::
