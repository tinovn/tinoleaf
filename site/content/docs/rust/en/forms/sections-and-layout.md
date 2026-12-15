---
title: Sections and layout
navTitle: Sections and layout
groupTitle: Guides
description: Arrange Rust form fields across 1–4 column grids, titled Section cards, horizontal Tab views, flat Fieldset groups, .aside() columns, and column_span widths.
order: 41
---

A `Form<M>` organizes fields either as a top-level list of `Section<M>` cards or into horizontal tabs via `Form::tabs(..)` where each tab holds one or more `Section<M>` cards. Inside any `Section<M>`, you can configure a 1 to 4 column responsive grid, mix standalone fields with flat `Fieldset<M>` groups, and size individual fields with `.column_span(1..=4)` or `.column_span_full()`.

## 1–4 column grids and field spans {#columns-and-spans}

- **`Form::columns(1..=4)`:** sets the default column count for the form (`Panel::check` rejects values outside `1..=4`).
- **`Section::columns(1..=4)` and `Fieldset::columns(1..=4)`:** override the grid column count locally for a section or fieldset; on narrow screens (`390 px`), every 2–4 column grid automatically collapses to a single column with no horizontal overflow.
- **`.column_span(1..=4)` and `.column_span_full()`:** stretch an individual field across `1` to `4` columns or across the full row of its enclosing grid.
- **`.aside()`:** places a `Section` in the narrower right-hand column on wide screens (supported both at the root level and inside any `Tab`).

```rust check="Form,Section,Fieldset,TextInput,MoneyInput,NumberInput,Textarea,columns,description,column_span,column_span_full,fieldset"
form.columns(2)
    .section(
        Section::make("Product details")
            .description("Name, code, and storefront pricing.")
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
            .field(Textarea::make(Product::description).label("Description").rows(5).column_span_full()),
    )
```

## Multi-tab forms and `Fieldset` groups {#tabs-and-fieldset}

For rich resources such as `ProductResource` in the Shop sample application, splitting the form into two tabs keeps each view focused while preserving unsaved input across tab switches. When validation fails on a hidden tab, the renderer switches back to the first tab with errors and shows a red error count pill:

{{snippet:product-form}}

- **Do not mix root sections with tabs:** `Panel::check` rejects forms that call both top-level `.section(..)` / `.field(..)` and `.tabs(..)` / `.tab(..)`, as well as empty tabs, empty fieldsets, or duplicate field names across tabs.
- **Untitled sections:** calling `form.field(..)` or `tab.field(..)` directly groups fields into an untitled section without a card heading (equivalent to `Section::untitled()`).
- **Flat `_records` payloads:** `Tab`, `Section`, and `Fieldset` are purely visual containers; `_records` still reads and writes a single flat JSON object.

:::cards
- forms/tabs | Tabs | Split long forms into horizontal tabs with error badges and automatic error-tab focus.
- forms/fieldset | Fieldset | Flat titled group with its own 1–4 column grid inside a Section.
- forms/section | Section | Titled card grouping fields with descriptions and aside layouts.
- forms/validation | Validation | Pair form fields with server-side `CreateInput` and `UpdateInput` rules.
:::
