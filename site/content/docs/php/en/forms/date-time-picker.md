---
title: DateTimePicker
navTitle: DateTimePicker
groupTitle: Fields
description: Wall-clock date-time input in PHP converting in the panel timezone to RFC 3339 strings.
order: 40.8
---

`DateTimePicker::make($name)` binds to a timestamp column on the Eloquent model (declare `'datetime'` or `'immutable_datetime'` in `$casts`). The renderer presents wall-clock time in `Panel::timezone` (default `'Asia/Ho_Chi_Minh'`) and emits RFC 3339 strings carrying the panel's offset (such as `'2026-12-15T09:30:00+07:00'`), independent of the operator's local OS timezone.

:::showcase field-datetime

## Usage {#usage}

```php check="DateTimePicker,label,hint,required"
DateTimePicker::make('placed_at')
    ->label('Placed at')
    ->hint('Shown in Asia/Ho_Chi_Minh panel time.')
    ->required();
```

## Options {#options}

### `DateTimePicker::make` {#make}

Creates a date-time input bound to a timestamp column name.

```php check="DateTimePicker"
DateTimePicker::make('placed_at');
```

### `default` {#default}

Pre-fills an RFC 3339 timestamp string on `{path}/{slug}/create`.

```php check="DateTimePicker,default"
DateTimePicker::make('placed_at')->default('2026-12-15T09:30:00+07:00');
```

### `label`, `required`, `disabled` {#state}

Sets the visible label, required indicator, or read-only disabled state.

```php check="DateTimePicker,label,required,disabled"
DateTimePicker::make('placed_at')->label('Order timestamp')->required();
DateTimePicker::make('placed_at')->disabled();
```

### `hint`, `placeholder`, `columnSpanFull` {#assist}

Attaches helper copy, placeholder text, or a full-row grid span.

```php check="DateTimePicker,hint,placeholder,columnSpanFull"
DateTimePicker::make('placed_at')
    ->hint('Formatted using Panel::timezone.')
    ->columnSpanFull();
```

## Testing {#testing}

```php check="Json,Saved"
$response = $this->actingAs($admin)
    ->patchJson('/admin/_records/orders/1', ['placed_at' => '2026-12-15T09:30:00+07:00'])
    ->assertOk();
Json::decode(Saved::class, $response->getContent());
```

:::cards
- forms/date-picker | DatePicker | Calendar date picker without time-of-day.
- core-concepts/localization-and-money | Localization, VND and time zones | How `Panel::timezone` governs timestamps across the panel.
:::
