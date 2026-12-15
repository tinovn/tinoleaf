---
title: Fieldset
navTitle: Fieldset
groupTitle: Layout components
description: Flat titled field group with its own 1–4 column grid inside a Go NewSection, avoiding nested shadowed cards.
order: 40.94
---

`tinoleaf.NewFieldset` groups related fields inside a `*tinoleaf.Section` using semantic `<fieldset>` and `<legend>` elements on a flat bordered surface (no nested `Card` shadow inside a `Card`). Each `Fieldset` can declare its own 1 to 4 column grid while `_records` payloads remain completely flat.

:::showcase layout-fieldset

## Usage {#usage}

```go check="NewSection,NewFieldset,NewTextInput,NewMoneyInput,NewNumberInput,Columns,Field,Fieldset,ColumnSpan"
tinoleaf.NewSection("Product details").
	Columns(3).
	Field(tinoleaf.NewTextInput(&p.Name).Label("Name").ColumnSpan(2).Required()).
	Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono().Required()).
	Fieldset(
		tinoleaf.NewFieldset("Pricing & stock").
			Columns(3).
			Field(tinoleaf.NewMoneyInput(&p.Price).Label("Price").Required()).
			Field(tinoleaf.NewMoneyInput(&p.ComparePrice).Label("Compare-at price")).
			Field(tinoleaf.NewNumberInput(&p.Stock).Label("Stock").Min(0).Suffix("pcs")),
	)
```

## Options {#options}

### `NewFieldset` {#new-fieldset}

Creates a titled fieldset group with a required `<legend>` title (boot checks reject blank titles).

```go check="NewFieldset"
tinoleaf.NewFieldset("Pricing & stock")
```

### `Columns` {#columns}

Sets a local 1 to 4 column grid inside the fieldset. When omitted, it inherits the enclosing `Section` or `Form` column count; on narrow viewports (`390 px`), every multi-column grid collapses to 1 column.

```go check="NewFieldset,NewMoneyInput,NewNumberInput,Columns,Field"
tinoleaf.NewFieldset("Pricing & stock").
	Columns(3).
	Field(tinoleaf.NewMoneyInput(&p.Price).Label("Price").Required()).
	Field(tinoleaf.NewMoneyInput(&p.ComparePrice).Label("Compare-at price")).
	Field(tinoleaf.NewNumberInput(&p.Stock).Label("Stock").Min(0).Suffix("pcs"))
```

### `Field` and `Section.Fieldset` {#field-and-section-fieldset}

`Fieldset.Field(..)` appends fields in order (supporting `.ColumnSpan(1..4)` and `.ColumnSpanFull()`). `Section.Fieldset(..)` inserts the group in declaration order alongside standalone fields; whenever a `Section` contains a `Fieldset`, schema v1.3 emits `fields: []` and places the ordered mix in `items`.

```go check="NewSection,NewFieldset,NewTextInput,Field,Fieldset"
tinoleaf.NewSection("Details").
	Field(tinoleaf.NewTextInput(&p.Name).Label("Name")).
	Fieldset(tinoleaf.NewFieldset("Identity").Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono()))
```

## Boot-time checks {#boot-checks}

- `Fieldset.Columns(..)` outside `1..4` fails panel boot checks.
- An empty `Fieldset` or blank title fails panel boot checks.
- Fields inside a `Fieldset` are flattened into the compiled form so `_records` and `_options` read, write, and check relationship scopes identically to top-level fields.

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_schema?page=products/create").
	AssertOK()
```

:::cards
- forms/tabs | Tabs | Combine `NewFieldset` groups inside multi-tab forms.
- forms/sections-and-layout | Sections and layout | Full guide to 1–4 column grids, `ColumnSpan`, and layout rules.
:::
