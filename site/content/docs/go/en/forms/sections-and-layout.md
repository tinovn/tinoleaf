---
title: Sections and layout
navTitle: Sections and layout
groupTitle: Guides
description: Arrange Go form fields across 1–4 column grids, NewSection cards, horizontal NewTab views, flat NewFieldset groups, .Aside() panels, and ColumnSpan widths.
order: 41
---

A `*tinoleaf.Form` organizes fields either as a top-level list of `*tinoleaf.Section` cards or into horizontal tabs via `Form.Tabs(..)` where each tab holds one or more `*tinoleaf.Section` cards. Inside any `Section`, you can set a 1 to 4 column responsive grid, mix standalone fields with flat `*tinoleaf.Fieldset` groups, and size individual fields with `.ColumnSpan(1..4)` or `.ColumnSpanFull()`.

## 1–4 column grids and field spans {#columns-and-spans}

- **`Form.Columns(1..4)`:** sets the default column count for the form (boot checks reject numbers outside `1..4`).
- **`Section.Columns(1..4)` and `Fieldset.Columns(1..4)`:** override the grid column count locally for a section or fieldset; on narrow viewports (`390 px`), every 2–4 column grid automatically collapses to a single column with no horizontal overflow.
- **`.ColumnSpan(1..4)` and `.ColumnSpanFull()`:** stretch an individual field across `1` to `4` columns or across the full row of its enclosing grid.
- **`.Aside()`:** places a `Section` in the narrower right-hand column on wide screens (supported both at the root level and inside any `Tab`).

```go check="NewForm,NewSection,NewFieldset,NewTextInput,NewMoneyInput,NewNumberInput,NewTextarea,Columns,Description,ColumnSpan,ColumnSpanFull,Fieldset"
tinoleaf.NewForm().
	Columns(2).
	Section(
		tinoleaf.NewSection("Product details").
			Description("Name, code, and storefront pricing.").
			Columns(3).
			Field(tinoleaf.NewTextInput(&p.Name).Label("Name").ColumnSpan(2).Required()).
			Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono().Required()).
			Fieldset(
				tinoleaf.NewFieldset("Pricing & stock").
					Columns(3).
					Field(tinoleaf.NewMoneyInput(&p.Price).Label("Price").Required()).
					Field(tinoleaf.NewMoneyInput(&p.ComparePrice).Label("Compare-at price")).
					Field(tinoleaf.NewNumberInput(&p.Stock).Label("Stock").Min(0).Suffix("pcs")),
			).
			Field(tinoleaf.NewTextarea(&p.Description).Label("Description").Rows(5).ColumnSpanFull()),
	)
```

## Multi-tab forms and `Fieldset` groups {#tabs-and-fieldset}

For rich resources such as `Products()` in the Shop sample application, splitting the form into two tabs keeps each view focused while preserving unsaved input across tab switches. When validation fails on a hidden tab, the renderer switches back to the first tab with errors and shows a red error count pill:

{{go-snippet:product-form}}

- **Do not mix root sections with tabs:** boot checks reject forms that call both top-level `.Section(..)` / `.Field(..)` and `.Tabs(..)` / `.Tab(..)`, as well as empty tabs, empty fieldsets, or duplicate field names across tabs.
- **Untitled sections:** calling `Form.Field(..)` or `Tab.Field(..)` directly groups fields into an untitled section without a card heading (equivalent to `tinoleaf.NewSection("")`).
- **Flat `_records` payloads:** `Tab`, `Section`, and `Fieldset` are purely visual containers; `_records` still reads and writes a single flat JSON object.

:::cards
- forms/tabs | Tabs | Split long forms into horizontal tabs with error badges and automatic error-tab focus.
- forms/fieldset | Fieldset | Flat titled group with its own 1–4 column grid inside a Section.
- forms/section | Section | Titled card grouping fields with descriptions and aside layouts.
- forms/validation | Validation | Pair form fields with server-side `Rules()` validation structs.
:::
