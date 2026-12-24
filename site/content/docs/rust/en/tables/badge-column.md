---
title: BadgeColumn
navTitle: BadgeColumn
groupTitle: Columns
description: Semantic status badge column in Rust mapping raw record values to explicit labels across five Color tones.
order: 50.4
---

`BadgeColumn` maps raw record status strings to human-readable labels inside a `StatusBadge` styled with one of the five semantic `Color` tokens (`Success`, `Warning`, `Danger`, `Info`, `Neutral`), ensuring status is never communicated by color alone. Unmapped values safely fall back to a neutral badge displaying the raw text.

:::showcase column-badge

## Usage {#usage}

{{snippet:order-badge}}

## Options {#options}

### `make` {#make}

Creates a badge column bound to a status column on model `M`.

```rust check="BadgeColumn,make"
BadgeColumn::make(Order::status)
```

### `option` {#option}

Registers one `(raw_value, display_label, Color)` mapping. Chain `.option(..)` for each domain state.

```rust check="BadgeColumn,Color,make,option,Warning,Info,Success,Danger,Neutral"
BadgeColumn::make(Order::status)
    .option("new", "Pending", Color::Warning)
    .option("ship", "Shipping", Color::Info)
    .option("paid", "Paid", Color::Success)
    .option("cancel", "Cancelled", Color::Danger)
    .option("draft", "Draft", Color::Neutral)
```

### `label`, `sortable`, `hide_below` {#common}

Sets the column header, enables sorting on the underlying status column, and hides below `Breakpoint::Md`, `Breakpoint::Lg`, or `Breakpoint::Xl`.

```rust check="BadgeColumn,Breakpoint,make,label,sortable,hide_below"
BadgeColumn::make(Order::status)
    .label("Status")
    .sortable()
    .hide_below(Breakpoint::Md)
```

### `editable` and `editable_options` {#editable}

Enables inline status switching via a `Popover` select control, inheriting static choices from the matching `Select` or `Radio` field in `Resource::form()`. Use `.editable_options(..)` to restrict inline edits to a non-empty subset of those choices.

```rust check="BadgeColumn,Color,make,option,editable,editable_options,Warning,Info,Success"
BadgeColumn::make(Order::status)
    .option("new", "Pending", Color::Warning)
    .option("ship", "Shipping", Color::Info)
    .option("paid", "Paid", Color::Success)
    .editable();

BadgeColumn::make(Order::status)
    .option("new", "Pending", Color::Warning)
    .option("ship", "Shipping", Color::Info)
    .editable_options([("new", "Pending"), ("ship", "Shipping")]);
```

### `plain` {#plain}

Shows the label as plain text, without the badge and its color. Use it for kinds, groups, and cycles, which are not a status. Filters, inline editing, and CSV exports work as with a badge. `BadgeEntry` has the same option.

```rust check="BadgeColumn,Color,make,option,plain,Neutral"
BadgeColumn::make(Product::unit)
    .option("box", "Box", Color::Neutral)
    .option("piece", "Piece", Color::Neutral)
    .plain()
```

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
let rows = app.get("/admin/_rows/orders?filter[status]=new").acting_as(&admin).await;
rows.assert_ok();
```

:::cards
- tables/inline-editing | Inline cell editing | Switch status badges inline with per-row policy gating.
- tables/select-filter | SelectFilter | Pair with `SelectFilter::chips()` for one-click status filtering.
- reference/icons-and-colors | Icons, colors and layout tokens | Reference all five `Color` tokens.
:::
