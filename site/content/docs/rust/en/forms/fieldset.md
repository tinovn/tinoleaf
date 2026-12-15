---
title: Fieldset
navTitle: Fieldset
groupTitle: Layout components
description: Flat titled field group with its own 1–4 column grid inside a Rust Section, avoiding nested shadowed cards.
order: 40.94
---

`Fieldset<M>` groups related fields inside a `Section<M>` using semantic `<fieldset>` and `<legend>` elements with a flat bordered surface (no nested `Card` shadow inside a `Card`). Each `Fieldset<M>` can define its own 1 to 4 column grid while `_records` payloads remain completely flat.

:::showcase layout-fieldset

## Usage {#usage}

```rust check="Section,Fieldset,TextInput,MoneyInput,NumberInput,make,columns,field,fieldset,column_span"
Section::make("Product details")
    .columns(3)
    .field(TextInput::make(Product::name).label("Name").column_span(2).required())
    .field(TextInput::make(Product::sku).label("SKU").mono().required())
    .fieldset(
        Fieldset::make("Pricing & stock")
            .columns(3)
            .field(MoneyInput::make(Product::price).label("Price").required())
            .field(MoneyInput::make(Product::compare_price).label("Compare-at price"))
            .field(NumberInput::make(Product::stock).label("Stock").min(0).suffix("pcs")),
    )
```

## Options {#options}

### `Fieldset::make` {#make}

Creates a titled fieldset group with a required `<legend>` title (`Panel::check` rejects blank titles).

```rust check="Fieldset,make"
Fieldset::make("Pricing & stock")
```

### `columns` {#columns}

Sets a local 1 to 4 column grid inside the fieldset. When omitted, it inherits the enclosing `Section` or `Form` column count; on narrow screens (`390 px`), every multi-column grid collapses to 1 column.

```rust check="Fieldset,MoneyInput,NumberInput,make,columns,field"
Fieldset::make("Pricing & stock")
    .columns(3)
    .field(MoneyInput::make(Product::price).label("Price").required())
    .field(MoneyInput::make(Product::compare_price).label("Compare-at price"))
    .field(NumberInput::make(Product::stock).label("Stock").min(0).suffix("pcs"))
```

### `field` and `Section::fieldset` {#field-and-section-fieldset}

`Fieldset::field(..)` appends fields in order (supporting `.column_span(1..=4)` and `.column_span_full()`). `Section::fieldset(..)` inserts the group in declaration order alongside standalone fields; whenever a `Section` contains a `Fieldset`, schema v1.3 emits `fields: []` and places the ordered mix in `items`.

```rust check="Section,Fieldset,TextInput,make,fieldset,field"
Section::make("Details")
    .field(TextInput::make(Product::name).label("Name"))
    .fieldset(Fieldset::make("Identity").field(TextInput::make(Product::sku).label("SKU").mono()))
```

## Boot-time checks {#boot-checks}

- `Fieldset::columns(..)` outside `1..=4` fails `Panel::check`.
- An empty `Fieldset` or blank title fails `Panel::check`.
- Fields inside a `Fieldset` are flattened into the form definition so `_records` and `_options` read, write, and check relationship scopes identically to top-level fields.

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
let page = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
page.assert_ok();
```

:::cards
- forms/tabs | Tabs | Combine `Fieldset` groups inside multi-tab forms.
- forms/sections-and-layout | Sections and layout | Full guide to 1–4 column grids, `column_span`, and layout rules.
:::
