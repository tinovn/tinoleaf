---
title: Sections and layout
navTitle: Sections and layout
groupTitle: Guides
description: Arrange form fields into one or two columns, titled or untitled sections, narrow .aside() panels, and full-width rows in Rust.
order: 41
---

A `Form<M>` organizes fields into one or more `Section<M>` cards, arranged in a one-column or two-column responsive layout.

## Form columns and `.aside()` sections {#columns-and-aside}

- **`Form::columns(1 | 2)`:** sets the field grid inside sections to `1` (default) or `2` columns (`Panel::check` rejects numbers outside `1..=2`).
- **`Section::make(title)`:** creates a titled card; add `.description("...")` for a subtitle line beneath the heading.
- **`.aside()`:** places the section in the narrower secondary column on wide viewports—ideal for pricing, inventory, and visibility toggles next to main content:

{{snippet:product-form}}

## Untitled sections and full-width fields {#untitled-and-spans}

- **Direct `.field(..)` on `Form`:** calling `form.field(..)` appends fields into an untitled main section without a card header (as in `CategoryResource` and `CustomerResource`). You can also construct one explicitly with `Section::untitled()`.
- **`.column_span_full()`:** stretches an individual field across both columns of a two-column form grid:

```rust check="Form,Section,TextInput,Textarea,columns,description,column_span_full,untitled"
form.columns(2)
    .section(
        Section::make("Chi tiết")
            .description("Thông tin hiển thị trên trang sản phẩm.")
            .field(TextInput::make(Product::name).label("Tên").required())
            .field(TextInput::make(Product::sku).label("SKU").mono().required())
            .field(Textarea::make(Product::description).label("Mô tả").rows(5).column_span_full()),
    )
    .section(Section::untitled().aside().field(Toggle::make(Product::is_visible)))
```

:::cards
- forms/fields | Fields | Inspect every field builder and its compile-time column type constraint.
- forms/validation | Validation | Pair form fields with server-side `CreateInput` and `UpdateInput` rules.
:::
