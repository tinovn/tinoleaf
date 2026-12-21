---
title: BadgeEntry
navTitle: BadgeEntry
groupTitle: Infolist entries
description: Semantic status badge entry in PHP mapping raw values to explicit StatusBadge labels across five Tinoleaf\Schema\Color tones.
order: 55.4
---

`BadgeEntry::make($column)` maps raw record values to human-readable text inside `StatusBadge` across five semantic `Color` tones (`Color::Success`, `Color::Warning`, `Color::Danger`, `Color::Info`, `Color::Neutral`) so status is never conveyed by color alone. Unmapped values fall back to a neutral badge displaying the raw text, and `null` renders `—`.

:::showcase entry-badge

## Usage {#usage}

```php check="BadgeEntry,label,option,Color"
BadgeEntry::make('status')
    ->label('Status')
    ->option('new', 'Pending', Color::Warning)
    ->option('ship', 'Shipping', Color::Info)
    ->option('done', 'Completed', Color::Success)
    ->option('cancel', 'Cancelled', Color::Danger)
    ->option('draft', 'Draft', Color::Neutral);
```

## Options {#options}

### `BadgeEntry::make` {#make}

Create a badge entry from a model column name; values are matched as strings against declared options.

```php check="BadgeEntry"
BadgeEntry::make('status');
```

### `option` and `options` {#option}

Register `(rawValue, displayLabel, Color)` mappings with chained `->option(..)` calls or pass a list of `BadgeOption` instances to `->options([...])`.

```php check="BadgeEntry,option,Color"
BadgeEntry::make('status')
    ->option('new', 'Pending', Color::Warning)
    ->option('done', 'Completed', Color::Success);
```

### `label`, `columnSpanFull` {#common}

Set the entry label and optionally span the full width of a multi-column section.

```php check="BadgeEntry,label,columnSpanFull"
BadgeEntry::make('status')
    ->label('Status')
    ->columnSpanFull();
```

:::cards
- tables/badge-column | BadgeColumn | Matching status badge column on PHP list tables.
- reference/icons-and-colors | Icons, colors and frames | Reference of all five `Color` tokens.
:::
