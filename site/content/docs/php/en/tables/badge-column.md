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

{{php-snippet:order-badge}}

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

Sets the column header, enables sorting on the underlying status column, and hides below `Breakpoint::Md`, `Breakpoint::Lg`, or `Breakpoint::Xl`.

```php check="BadgeColumn,label,sortable,hideBelow,Breakpoint"
BadgeColumn::make('status')
    ->label('Status')
    ->sortable()
    ->hideBelow(Breakpoint::Md);
```

### `editable` and `editableOptions` {#editable}

Enables inline status switching via a `Popover` select control, inheriting static choices from the matching `Select` or `Radio` field in `Resource::form()`. Use `->editableOptions([...])` to restrict inline edits to a non-empty subset of those choices.

```php check="BadgeColumn,Color,option,editable,editableOptions"
BadgeColumn::make('status')
    ->option('new', 'Pending', Color::Warning)
    ->option('ship', 'Shipping', Color::Info)
    ->option('paid', 'Paid', Color::Success)
    ->editable();

BadgeColumn::make('status')
    ->option('new', 'Pending', Color::Warning)
    ->option('ship', 'Shipping', Color::Info)
    ->editableOptions([
        'new' => 'Pending',
        'ship' => 'Shipping',
    ]);
```

### `plain` {#plain}

Shows the label as plain text, without the badge and its color. Use it for kinds, groups, and cycles, which are not a status. Filters, inline editing, and CSV exports work as with a badge. `BadgeEntry` has the same option.

```php check="BadgeColumn,Color,option,plain"
BadgeColumn::make('unit')
    ->option('box', 'Box', Color::Neutral)
    ->option('piece', 'Piece', Color::Neutral)
    ->plain();
```

## Testing {#testing}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/orders?filter[status]=new')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/inline-editing | Inline cell editing | Switch status badges inline with per-row policy gating.
- tables/select-filter | SelectFilter | Pair with `SelectFilter::make('status')->chips()` for one-click status filtering.
- reference/icons-and-colors | Icons, colors and layout tokens | Reference all five `Color` enum cases.
:::
