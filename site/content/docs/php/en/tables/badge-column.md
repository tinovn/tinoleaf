---
title: BadgeColumn
navTitle: BadgeColumn
groupTitle: Columns
description: Semantic status badge column in PHP mapping raw record values to explicit labels across five Tinoleaf\Schema\Color tones.
order: 50.4
---

`BadgeColumn::make($column)` maps raw record status strings to human-readable labels inside a `StatusBadge` styled with one of the five semantic `Color` enum cases (`Color::Success`, `Color::Warning`, `Color::Danger`, `Color::Info`, `Color::Neutral`), ensuring status is never communicated by color alone.

:::showcase column-badge

## Usage {#usage}

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="BadgeColumn,label,option,Color"
BadgeColumn::make('status')
    ->label('Status')
    ->option('new', 'Pending', Color::Warning)
    ->option('ship', 'Shipping', Color::Info)
    ->option('paid', 'Paid', Color::Success)
    ->option('cancel', 'Cancelled', Color::Danger)
    ->option('refund', 'Refunded', Color::Neutral);
```

## Options {#options}

### `BadgeColumn::make` {#make}

Creates a badge column bound to a status column name on the model.

```php check="BadgeColumn"
BadgeColumn::make('status');
```

### `option` and `options` {#option}

Registers `(raw_value, display_label, Color)` mappings with chained `->option(..)` calls or a list of `BadgeOption` instances via `->options([...])`.

```php check="BadgeColumn,option,Color"
BadgeColumn::make('status')
    ->option('new', 'Pending', Color::Warning)
    ->option('ship', 'Shipping', Color::Info)
    ->option('paid', 'Paid', Color::Success)
    ->option('cancel', 'Cancelled', Color::Danger)
    ->option('draft', 'Draft', Color::Neutral);
```

### `label`, `sortable`, `hideBelow` {#common}

Sets the column header, enables sorting on the underlying status column, and hides below `Breakpoint::Md` or `Breakpoint::Lg`.

```php check="BadgeColumn,label,sortable,hideBelow,Breakpoint"
BadgeColumn::make('status')
    ->label('Status')
    ->sortable()
    ->hideBelow(Breakpoint::Md);
```

## Testing {#testing}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/orders?filter[status]=new')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/select-filter | SelectFilter | Pair with `SelectFilter::make('status')->chips()` for one-click status filtering.
- reference/icons-and-colors | Icons, colors and layout tokens | Reference all five `Color` enum cases.
:::
