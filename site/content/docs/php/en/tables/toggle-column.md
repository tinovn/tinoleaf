---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Columns
description: Centered read-only boolean switch column for boolean columns in PHP with explicit Yes/No accessibility labels.
order: 50.5
---

`ToggleColumn::make($column)` reads a boolean column on the Eloquent model and renders a centered read-only `Switch` carrying an explicit accessible label (`"<Label>: Yes"` or `"<Label>: No"`).

:::showcase column-toggle

## Usage {#usage}

```php check="ToggleColumn,label,sortable"
ToggleColumn::make('is_visible')
    ->label('Visible')
    ->sortable();
```

## Options {#options}

### `ToggleColumn::make` {#make}

Creates a read-only toggle column bound to a boolean column name.

```php check="ToggleColumn"
ToggleColumn::make('is_visible');
```

### `label` {#label}

Sets the column header and accessible switch prefix.

```php check="ToggleColumn,label"
ToggleColumn::make('is_visible')->label('Visible');
```

### `sortable` {#sortable}

Whitelists the boolean column for `?sort=<col>&dir=asc|desc`.

```php check="ToggleColumn,sortable"
ToggleColumn::make('is_visible')->sortable();
```

### `hideBelow` {#hide-below}

Hides the column below `Breakpoint::Md` (`768 px`) or `Breakpoint::Lg` (`1024 px`).

```php check="ToggleColumn,hideBelow,Breakpoint"
ToggleColumn::make('is_visible')->hideBelow(Breakpoint::Md);
```

## Testing {#testing}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?filter[is_visible]=true')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- forms/toggle | Toggle | Interactive boolean switch for PHP forms.
- tables/ternary-filter | TernaryFilter | Three-state boolean filter for PHP list tables.
:::
