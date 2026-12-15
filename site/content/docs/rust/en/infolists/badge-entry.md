---
title: BadgeEntry
navTitle: BadgeEntry
groupTitle: Infolist entries
description: Semantic status badge entry in Rust mapping raw values to explicit StatusBadge labels across five Color tones.
order: 55.4
---

`BadgeEntry` maps raw record values to human-readable text inside `StatusBadge` across five semantic `Color` tones (`Success`, `Warning`, `Danger`, `Info`, `Neutral`) so status is never conveyed by color alone. Unmapped values fall back to a neutral badge displaying the raw text, and `null` renders `—`.

:::showcase entry-badge

## Usage {#usage}

```rust check="BadgeEntry,Color,make,label,option,Warning,Info,Success,Danger,Neutral"
BadgeEntry::make(Order::status)
    .label("Status")
    .option("new", "Pending", Color::Warning)
    .option("ship", "Shipping", Color::Info)
    .option("done", "Completed", Color::Success)
    .option("cancel", "Cancelled", Color::Danger)
    .option("draft", "Draft", Color::Neutral)
```

## Options {#options}

### `make` {#make}

Create a badge entry from any model column; values are matched as strings against declared options.

```rust check="BadgeEntry,make"
BadgeEntry::make(Order::status)
```

### `option` {#option}

Register a `(raw_value, display_label, Color)` mapping. Chain once per status value.

```rust check="BadgeEntry,Color,make,option,Warning,Success"
BadgeEntry::make(Order::status)
    .option("new", "Pending", Color::Warning)
    .option("done", "Completed", Color::Success)
```

### `label`, `column_span_full` {#common}

Set the entry label and optionally span the full width of a multi-column section.

```rust check="BadgeEntry,make,label,column_span_full"
BadgeEntry::make(Order::status)
    .label("Status")
    .column_span_full()
```

:::cards
- tables/badge-column | BadgeColumn | Matching status badge column on list tables.
- reference/icons-and-colors | Icons, colors and frames | Reference of all five `Color` tokens.
:::
