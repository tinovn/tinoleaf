---
title: DatePicker
navTitle: DatePicker
groupTitle: Fields
description: Timezone-free YYYY-MM-DD calendar input in PHP.
order: 40.7
---

`DatePicker::make($name)` binds to a date column on the Eloquent model (declare `'date'` or `'immutable_date'` in `$casts`). Values travel across `schema/v1` JSON as exact `YYYY-MM-DD` strings (or `null` when cleared) without browser timezone shifting.

:::showcase field-date

## Usage {#usage}

```php check="DatePicker,label,hint,required"
DatePicker::make('starts_on')
    ->label('Start date')
    ->hint('Evaluated as a calendar day without timezone offset.')
    ->required();
```

## Options {#options}

### `DatePicker::make` {#make}

Creates a date picker bound to a date column name.

```php check="DatePicker"
DatePicker::make('starts_on');
```

### `default` {#default}

Pre-fills a default `YYYY-MM-DD` string on `{path}/{slug}/create`.

```php check="DatePicker,default"
DatePicker::make('starts_on')->default('2026-12-20');
```

### `label`, `required`, `disabled` {#state}

Sets the visible label, required indicator, or read-only disabled state.

```php check="DatePicker,label,required,disabled"
DatePicker::make('starts_on')->label('Effective date')->required();
DatePicker::make('ends_on')->disabled();
```

### `hint`, `placeholder`, `columnSpanFull` {#assist}

Attaches helper copy, placeholder text, or a full-row grid span.

```php check="DatePicker,hint,placeholder,columnSpanFull"
DatePicker::make('starts_on')
    ->placeholder('YYYY-MM-DD')
    ->hint('ISO 8601 calendar date.')
    ->columnSpanFull();
```

## Testing {#testing}

```php check="Json,Saved"
$response = $this->actingAs($admin)
    ->patchJson('/admin/_records/promotions/1', ['starts_on' => '2026-12-20'])
    ->assertOk();
Json::decode(Saved::class, $response->getContent());
```

:::cards
- forms/date-time-picker | DateTimePicker | Date and wall-clock time input in the panel timezone.
- tables/date-column | DateColumn | Formatted `<time>` column for dates and timestamps.
:::
