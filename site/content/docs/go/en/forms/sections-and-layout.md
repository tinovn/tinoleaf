---
title: Sections and layout
navTitle: Sections and layout
groupTitle: Guides
description: Arrange Go form fields into one or two columns, titled or untitled sections, narrow .Aside() panels, and full-width rows.
order: 41
---

A `*tinoleaf.Form` organizes fields into one or more `*tinoleaf.Section` cards arranged in a one-column or two-column responsive layout.

## Form columns and `.Aside()` sections {#columns-and-aside}

- **`Form.Columns(1 | 2)`:** sets the field grid inside sections to `1` (default) or `2` columns (boot checks reject numbers outside `1..2`).
- **`tinoleaf.NewSection(title)`:** creates a card with `title` (pass `""` for an untitled card); add `.Description("...")` for a subtitle line under the heading.
- **`.Aside()`:** places the section in the narrow side column on wide screens—ideal for pricing, stock, and visibility switches alongside primary details:

{{go-snippet:product-form}}

## Untitled sections and full-width fields {#untitled-and-spans}

- **Direct `.Field(..)` on `Form`:** calling `tinoleaf.NewForm().Field(..)` appends fields directly to an untitled main section without a card heading (as in `Categories()` and `Customers()`).
- **`.ColumnSpanFull()`:** stretches an individual field across both columns of a two-column form grid:

```go check="NewForm,NewSection,NewTextInput,NewTextarea,NewToggle,Columns,Description,ColumnSpanFull,Aside"
tinoleaf.NewForm().
	Columns(2).
	Section(
		tinoleaf.NewSection("Chi tiết").
			Description("Thông tin hiển thị trên trang sản phẩm.").
			Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
			Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono().Required()).
			Field(tinoleaf.NewTextarea(&p.Description).Label("Mô tả").Rows(5).ColumnSpanFull()),
	).
	Section(tinoleaf.NewSection("").Aside().Field(tinoleaf.NewToggle(&p.IsVisible)))
```

:::cards
- forms/fields | Fields | Inspect every Go field builder and its generic type constraint.
- forms/validation | Validation | Pair form fields with server-side `Rules()` validation structs.
:::
