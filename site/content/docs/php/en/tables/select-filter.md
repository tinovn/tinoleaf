---
title: SelectFilter
navTitle: SelectFilter
groupTitle: Filters
description: Dropdown, pill chip strip, or remote relationship filter for PHP list tables with strict query-parameter whitelisting.
order: 50.7
---

`SelectFilter::make($column)` filters table rows via `?filter[<column>]=<value>`. You can chain static `->option($value, $label)` calls (rendered as a dropdown or as a one-click `->chips()` strip) or load choices dynamically via `->relationship(..)` through `_options`.

:::showcase filter-select

## Usage {#usage}

```php check="Table,SelectFilter,filter,label,option,chips,relationship,searchable"
Table::make()
    ->filter(
        SelectFilter::make('status')
            ->label('Status')
            ->option('new', 'Pending')
            ->option('ship', 'Shipping')
            ->option('paid', 'Paid')
            ->chips(),
    )
    ->filter(
        SelectFilter::make('category_id')
            ->label('Category')
            ->relationship(Category::class, 'name')
            ->searchable(),
    );
```

## Options {#options}

### `SelectFilter::make` {#make}

Creates a filter bound to a column name on the model. Undeclared filter names on `_rows` are rejected with `422`.

```php check="SelectFilter"
SelectFilter::make('category_id');
```

### `label` {#label}

Sets the filter control label and active filter pill prefix.

```php check="SelectFilter,label"
SelectFilter::make('category_id')->label('Category');
```

### `option` and `options` {#option}

Appends static `($value, $label)` choices with `->option(..)` or passes a list of `Choice` instances or associative array to `->options([...])`.

```php check="SelectFilter,option"
SelectFilter::make('status')
    ->option('new', 'Pending')
    ->option('paid', 'Paid');
```

### `chips` {#chips}

Renders the first static select filter as a horizontal pill-chip bar inside `FilterBar`.

```php check="SelectFilter,option,chips"
SelectFilter::make('status')
    ->option('new', 'Pending')
    ->option('paid', 'Paid')
    ->chips();
```

### `relationship` and `searchable` {#relationship}

Loads up to 50 choices from `GET {path}/_options/{resource}/{field}` scoped by the target resource's `query($user)` and `Policy::viewAny`, with optional `->searchable()` query filtering.

```php check="SelectFilter,relationship,searchable"
SelectFilter::make('category_id')
    ->relationship(Category::class, 'name')
    ->searchable();
```

### `default` {#default}

Sets the initial value applied by the renderer when the list URL omits `filter[<name>]`. When static `->option(..)` choices are declared, `Panel::check()` stops boot if `default` is not among them.

```php check="SelectFilter,option,default"
SelectFilter::make('status')
    ->option('new', 'Pending')
    ->option('paid', 'Paid')
    ->default('new');
```

The server **never** auto-applies `default` on `_rows` or `_export`; the renderer reflects defaults in the URL. Clearing a filter sends an empty `?filter[<name>]=`, which the server treats as unfiltered (`200` on both `_rows` and `_export`).

## Testing {#testing}

```php check="Json,Rows,ValidationError"
$ok = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[category_id]=1')->assertOk();
Json::decode(Rows::class, $ok->getContent());

$this->actingAs($admin)->getJson('/admin/_rows/products?filter[category_id]=')->assertOk();

$bad = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[undeclared]=1')->assertUnprocessable();
Json::decode(ValidationError::class, $bad->getContent());
```

:::cards
- tables/ternary-filter | TernaryFilter | Three-state All / True / False filter for boolean columns.
- forms/select | Select | Static dropdown and remote relationship `Combobox` for PHP forms.
:::
