---
title: Section
navTitle: Section
groupTitle: Layout components
description: Card container grouping related form fields in Go with optional headings, descriptions, and two-column main/aside splits.
order: 40.9
---

`tinoleaf.NewSection` groups related inputs inside a `Card` (laying out its fields in a two-column `FormGrid` above `768 px`). When paired with `tinoleaf.NewForm().Columns(2)` and `.Aside()`, the renderer arranges primary sections in the wider left track and `.Aside()` sections in the narrower right track.

:::showcase layout-section

## Usage {#usage}

{{go-snippet:product-form}}

## Options {#options}

### `NewSection` {#new-section}

Creates a section card with a heading; pass an empty string `tinoleaf.NewSection("")` for an untitled card.

```go check="NewSection"
main := tinoleaf.NewSection("Product details")
plain := tinoleaf.NewSection("")
```

### `Description` {#description}

Displays a concise subtitle line beneath the section title.

```go check="NewSection,Description"
tinoleaf.NewSection("Product details").
	Description("Name, SKU, and storefront description.")
```

### `Aside` {#aside}

Places the section in the narrower side column of a two-column form (`.Columns(2)`).

```go check="NewSection,Aside"
tinoleaf.NewSection("Pricing & inventory").Aside()
```

### `Field` {#field}

Appends a typed field builder to the section in declaration order.

```go check="NewSection,Field,NewTextInput"
tinoleaf.NewSection("Details").Field(tinoleaf.NewTextInput(&p.Name))
```

### `Form.Columns` and `Form.Section` {#form-columns}

`Form.Columns` accepts `1` (default) or `2` (boot validation rejects values outside `{1, 2}`). `Form.Section` registers each `Section` on the form.

```go check="NewForm,NewSection,Columns,Section,Aside"
tinoleaf.NewForm().
	Columns(2).
	Section(tinoleaf.NewSection("Main")).
	Section(tinoleaf.NewSection("Sidebar").Aside())
```

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_schema?page=products/create").
	AssertOK()
```

:::cards
- forms/sections-and-layout | Sections and layout | Detailed guide to two-column splits and full-width fields.
- forms/text-input | TextInput | Add typed form fields inside a `Section`.
:::
