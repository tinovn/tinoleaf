---
title: BooleanEntry
navTitle: BooleanEntry
groupTitle: Infolist entries
description: Read-only boolean entry for BoolValue columns in Rust rendering localized Yes/No or custom true/false status badges.
order: 55.5
---

`BooleanEntry` binds to a boolean column (`BoolValue`: `bool` or `Option<bool>`) and renders a read-only `StatusBadge` (`ok` when true, `off` when false). By default it uses the panel locale (`Có` / `Không` in Vietnamese, `Yes` / `No` in English), or domain labels via `.true_label(..)` and `.false_label(..)`.

:::showcase entry-boolean

## Usage {#usage}

```rust check="InfolistSection,BooleanEntry,make,entry,label,true_label,false_label"
InfolistSection::make("Visibility")
    .entry(
        BooleanEntry::make(Product::is_visible)
            .label("Storefront")
            .true_label("Visible")
            .false_label("Hidden"),
    )
```

## Options {#options}

### `make` {#make}

Create a boolean entry from a `BoolValue` column on model `M`. Non-boolean columns fail `cargo build`.

```rust check="BooleanEntry,make"
BooleanEntry::make(Product::is_visible)
```

### `true_label` and `false_label` {#custom-labels}

Customize the text rendered for `true` and `false`. Omit to use the panel's localized `Yes` / `No` defaults.

```rust check="BooleanEntry,make,true_label,false_label"
BooleanEntry::make(Product::is_visible)
    .true_label("Visible")
    .false_label("Hidden")
```

### `label`, `column_span_full` {#common}

Set the entry label and optionally span the full width of a multi-column section.

```rust check="BooleanEntry,make,label,column_span_full"
BooleanEntry::make(Product::is_visible)
    .label("Storefront")
    .column_span_full()
```

:::cards
- tables/toggle-column | ToggleColumn | Read-only boolean switch column on list tables.
- forms/toggle | Toggle | Editable boolean switch field on resource forms.
:::
