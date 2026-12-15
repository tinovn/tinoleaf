---
title: Section
navTitle: Section
groupTitle: Layout components
description: Card container grouping related form fields in Rust with optional headings, descriptions, and two-column main/aside splits.
order: 40.9
---

`Section` groups related inputs inside a `Card` (laying out its fields in a two-column `FormGrid` above `768 px`). When paired with `Form::new().columns(2)` and `.aside()`, the renderer arranges primary sections in the wider left track and `.aside()` sections in the narrower right track.

:::showcase layout-section

## Usage {#usage}

{{snippet:product-form}}

## Options {#options}

### `Section::make` {#make}

Creates a section card with a visible heading.

```rust check="Section,make"
Section::make("Product details")
```

### `Section::untitled` {#untitled}

Creates an untitled card wrapper (matching the implicit section created when calling `Form::new().field(..)` directly).

```rust check="Section,untitled"
Section::untitled()
```

### `description` {#description}

Displays a concise subtitle line beneath the section title.

```rust check="Section,make,description"
Section::make("Product details")
    .description("Name, SKU, and storefront description.")
```

### `aside` {#aside}

Places the section in the narrower side column of a two-column form (`.columns(2)`).

```rust check="Section,make,aside"
Section::make("Pricing & inventory").aside()
```

### `field` {#field}

Appends a typed field builder to the section in declaration order.

```rust check="Section,make,field,TextInput"
Section::make("Details").field(TextInput::make(Product::name))
```

### `Form::columns` and `Form::section` {#form-columns}

`Form::columns` accepts `1` (default) or `2` (`Panel::check` rejects values outside `{1, 2}`). `Form::section` registers each `Section` on the form.

```rust check="Form,Section,columns,section,make"
Form::new()
    .columns(2)
    .section(Section::make("Main"))
    .section(Section::make("Sidebar").aside())
```

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
let page = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
page.assert_ok();
```

:::cards
- forms/sections-and-layout | Sections and layout | Detailed guide to two-column splits and full-width fields.
- forms/text-input | TextInput | Add typed form fields inside a `Section`.
:::
