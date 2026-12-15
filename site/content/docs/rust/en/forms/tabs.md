---
title: Tabs
navTitle: Tabs
groupTitle: Layout components
description: Split Rust forms into horizontal PageTabs, preserve unsaved input across tab switches, and jump automatically to the first tab with validation errors.
order: 40.92
---

`Tab<M>` and `Form::tabs(..)` divide large forms into horizontal tabs built on Tino Design System v2 `PageTabs`. All tabs share one form state so switching tabs never drops typed values; when client rules or a server `422` response flags a field on another tab, the renderer displays a red error count pill on every affected tab, switches to the first invalid tab, and moves focus to its first error field.

:::showcase layout-tabs

## Usage {#usage}

{{snippet:product-form}}

## Options {#options}

### `Tab::make` {#make}

Creates a tab with a unique slug identifier (lowercase ASCII letters, digits, `-`) and its tab label.

```rust check="Tab,make"
Tab::make("details", "Details & pricing")
```

### `icon` {#icon}

Attaches a schema `Icon` to the tab metadata (schema v1.3).

```rust check="Tab,make,icon,Icon"
Tab::make("details", "Details & pricing").icon(Icon::Cube)
```

### `section` and `field` {#section-and-field}

Each tab holds one or more `Section<M>` cards (supporting `.columns(1..=4)`, `.fieldset(..)`, and `.aside()`). Call `.field(..)` directly to append to an untitled section inside the tab.

```rust check="Tab,Section,Toggle,make,section,field"
Tab::make("visibility", "Visibility")
    .section(
        Section::make("Storefront")
            .field(Toggle::make(Product::is_visible).label("Visible in the shop")),
    )
```

### `Form::tabs`, `Form::tab`, and `Tabs` {#form-tabs}

`Form::tabs(..)` accepts an array `[Tab::make(..), ..]`, a `Vec<Tab<M>>`, or `Tabs::new().tab(..)`. Do not mix top-level `Form::section(..)` / `Form::field(..)` with `Form::tabs(..)`.

```rust check="Form,Tabs,Tab,Section,TextInput,tabs,tab,make,section,field"
Form::new().tabs(
    Tabs::new()
        .tab(Tab::make("details", "Details").section(Section::make("Basics").field(TextInput::make(Product::name))))
        .tab(Tab::make("options", "Options").field(TextInput::make(Product::sku))),
)
```

## Boot-time checks {#boot-checks}

`Panel::check` stops the application at boot if:

- A form mixes top-level sections/fields with `tabs`.
- Two tabs share an `id`, or a tab `id` is not a valid slug (`a-z`, `0-9`, `-`).
- A tab has no sections or an empty label.
- Two tabs declare the same field name.

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
let page = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
page.assert_ok();
```

:::cards
- forms/fieldset | Fieldset | Flat titled group with its own 1–4 column grid inside a Section.
- forms/sections-and-layout | Sections and layout | Full guide to 1–4 column grids, `column_span`, and layout rules.
:::
