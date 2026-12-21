---
title: TernaryFilter
navTitle: TernaryFilter
groupTitle: Filters
description: Three-state boolean filter (All, True, False) for boolean columns in PHP with customizable trueLabel and falseLabel copy.
order: 50.8
---

`TernaryFilter::make($column)` filters a boolean column across three states: unfiltered (empty), `'true'`, and `'false'` (any other non-empty query string is rejected with `422`).

:::showcase filter-ternary

## Usage {#usage}

```php check="TernaryFilter,label,trueLabel,falseLabel"
TernaryFilter::make('is_visible')
    ->label('Storefront')
    ->trueLabel('Visible')
    ->falseLabel('Hidden');
```

## Options {#options}

### `TernaryFilter::make` {#make}

Creates a three-state filter bound to a boolean column name.

```php check="TernaryFilter"
TernaryFilter::make('is_visible');
```

### `label` {#label}

Sets the filter label inside `FilterBar`.

```php check="TernaryFilter,label"
TernaryFilter::make('is_visible')->label('Storefront');
```

### `trueLabel` and `falseLabel` {#custom-labels}

Overrides the default `'Yes'` / `'No'` choice labels with domain-specific copy.

```php check="TernaryFilter,trueLabel,falseLabel"
TernaryFilter::make('is_visible')
    ->trueLabel('Visible')
    ->falseLabel('Hidden');
```

### `default` {#default}

Sets the initial boolean filter (`true` or `false`) applied by the renderer via URL when `filter[<name>]` is absent. The server **never** auto-applies defaults; an empty `?filter[<name>]=` parameter is ignored as unfiltered (`200` on both `_rows` and `_export`).

```php file="php/examples/shop/app/Tinoleaf/Warehouse/Resources/StockResource.php" check="TernaryFilter,label,trueLabel,falseLabel,default"
TernaryFilter::make('is_visible')
    ->label('Active')
    ->trueLabel('Active')
    ->falseLabel('Hidden')
    ->default(true);
```

## Testing {#testing}

```php check="Json,Rows,ValidationError"
$ok = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[is_visible]=false')->assertOk();
Json::decode(Rows::class, $ok->getContent());

$this->actingAs($admin)->getJson('/admin/_rows/products?filter[is_visible]=')->assertOk();

$bad = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[is_visible]=invalid')->assertUnprocessable();
Json::decode(ValidationError::class, $bad->getContent());
```

:::cards
- tables/select-filter | SelectFilter | Dropdown, chip, and `belongs_to` relationship filter.
- tables/toggle-column | ToggleColumn | Centered read-only switch column in PHP list tables.
:::
