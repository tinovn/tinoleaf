---
title: BooleanEntry
navTitle: BooleanEntry
groupTitle: Infolist entries
description: Read-only boolean entry for boolean columns in PHP rendering localized Yes/No or custom true/false status badges.
order: 55.5
---

`BooleanEntry::make($column)` reads a boolean column on the Eloquent model and renders a read-only `StatusBadge` (`ok` when true, `off` when false). By default it uses the panel locale (`Có` / `Không` in Vietnamese, `Yes` / `No` in English), or domain labels via `->trueLabel(..)` and `->falseLabel(..)`.

:::showcase entry-boolean

## Usage {#usage}

```php check="InfolistSection,BooleanEntry,entry,label,trueLabel,falseLabel"
InfolistSection::make('Visibility')
    ->entry(
        BooleanEntry::make('is_visible')
            ->label('Storefront')
            ->trueLabel('Visible')
            ->falseLabel('Hidden')
    );
```

## Options {#options}

### `BooleanEntry::make` {#make}

Create a boolean entry from a boolean column name (declare `'is_visible' => 'boolean'` in the model's `$casts`).

```php check="BooleanEntry"
BooleanEntry::make('is_visible');
```

### `trueLabel` and `falseLabel` {#custom-labels}

Customize the text rendered for `true` and `false`. Omit to use the panel's localized `Yes` / `No` defaults.

```php check="BooleanEntry,trueLabel,falseLabel"
BooleanEntry::make('is_visible')
    ->trueLabel('Visible')
    ->falseLabel('Hidden');
```

### `label`, `columnSpanFull` {#common}

Set the entry label and optionally span the full width of a multi-column section.

```php check="BooleanEntry,label,columnSpanFull"
BooleanEntry::make('is_visible')
    ->label('Storefront')
    ->columnSpanFull();
```

:::cards
- tables/toggle-column | ToggleColumn | Read-only boolean switch column on PHP list tables.
- forms/toggle | Toggle | Editable boolean switch field on PHP resource forms.
:::
