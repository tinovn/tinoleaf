---
title: NumberColumn
navTitle: NumberColumn
groupTitle: Columns
description: Right-aligned tabular numeric column for numeric columns in PHP with locale grouping, fixed decimals, and non-breaking unit suffixes.
order: 50.2
---

`NumberColumn::make($column)` reads an integer or floating-point column, right-aligns cells with `tabular-nums`, formats thousand/decimal separators in the panel language (`1.204` in `Locale::Vi`, `1,204` in `Locale::En`), and appends optional units after a non-breaking space (`32 pcs`).

:::showcase column-number

## Usage {#usage}

```php check="NumberColumn,label,suffix,decimals,sortable,hideBelow,Breakpoint"
$stock = NumberColumn::make('stock')
    ->label('Stock')
    ->suffix('pcs')
    ->sortable();

$items = NumberColumn::make('items_count')
    ->label('Items')
    ->decimals(0)
    ->suffix('items')
    ->hideBelow(Breakpoint::Md);
```

## Options {#options}

### `NumberColumn::make` {#make}

Creates a numeric column bound to a numeric column name.

```php check="NumberColumn"
NumberColumn::make('stock');
```

### `decimals` {#decimals}

Sets the exact number of fractional digits rendered.

```php check="NumberColumn,decimals"
NumberColumn::make('stock')->decimals(2);
```

### `suffix` {#suffix}

Appends a unit label (`'pcs'`, `'kg'`, `'%'`) separated by `\u00a0`.

```php check="NumberColumn,suffix"
NumberColumn::make('stock')->suffix('pcs');
```

### `label`, `sortable`, `hideBelow` {#common}

Sets the column header, enables numeric sorting, and hides the column below `Breakpoint::Md`, `Breakpoint::Lg`, or `Breakpoint::Xl`.

```php check="NumberColumn,label,sortable,hideBelow,Breakpoint"
NumberColumn::make('stock')
    ->label('Stock')
    ->sortable()
    ->hideBelow(Breakpoint::Lg);
```

### `editable` {#editable}

Enables inline numeric editing via a controlled `Popover`, inheriting `required`, `min`, `max`, `step`, and `disabledWhen` / `visibleWhen` from the matching `NumberInput` in `Resource::form()` and validating via `Resource::rules($record)`.

```php check="NumberColumn,label,suffix,sortable,editable"
NumberColumn::make('stock')
    ->label('Stock')
    ->suffix('pcs')
    ->sortable()
    ->editable();
```

### `sum`, `avg`, `min`, `max`, `summarize` {#summaries}

Renders numeric column aggregates in the table footer and switches instantly to ticked rows.

```php check="NumberColumn,SummaryKind,label,suffix,sum,avg,summarize,Sum,Max"
NumberColumn::make('stock')
    ->label('Stock')
    ->suffix('pcs')
    ->sum()
    ->avg();

NumberColumn::make('items_count')
    ->label('Items')
    ->summarize([SummaryKind::Sum, SummaryKind::Max]);
```

## Testing {#testing}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?sort=stock&dir=desc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/summaries | Selection summary bar | Filtered server aggregates and zero-latency row selection tallies.
- tables/inline-editing | Inline cell editing | Controlled `Popover` numeric edits and `PATCH /_cell` authorization.
- forms/number-input | NumberInput | Numeric form input with bounds, steps, and suffixes.
- tables/money-column | MoneyColumn | Minor-unit integer money column defaulting to VND.
:::
