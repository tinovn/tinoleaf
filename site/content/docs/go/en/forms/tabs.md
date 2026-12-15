---
title: Tabs
navTitle: Tabs
groupTitle: Layout components
description: Split Go forms into horizontal PageTabs with NewTab and Form.Tabs, keep unsaved values across tabs, and jump automatically to the first tab with errors.
order: 40.92
---

`tinoleaf.NewTab` and `Form.Tabs(..)` split large forms into horizontal tabs built on Tino Design System v2 `PageTabs`. Every tab shares one form state so switching tabs never drops typed values; when client validation or a server `422` response flags a field on another tab, the renderer shows a red error count pill on each affected tab, switches to the first tab with an error, and focuses its first invalid field.

:::showcase layout-tabs

## Usage {#usage}

{{go-snippet:product-form}}

## Options {#options}

### `NewTab` {#new-tab}

Creates a tab with a unique slug identifier (lowercase ASCII letters, digits, `-`) and its visible tab label.

```go check="NewTab"
tinoleaf.NewTab("details", "Details & pricing")
```

### `Icon` {#icon}

Attaches a `schema.Icon` to the tab metadata (schema v1.3).

```go check="NewTab,Icon,IconCube"
tinoleaf.NewTab("details", "Details & pricing").Icon(schema.IconCube)
```

### `Section` and `Field` {#section-and-field}

Each tab holds one or more `*tinoleaf.Section` cards (supporting `.Columns(1..4)`, `.Fieldset(..)`, and `.Aside()`). Call `.Field(..)` directly to append to an untitled section inside the tab.

```go check="NewTab,NewSection,NewToggle,Section,Field"
tinoleaf.NewTab("visibility", "Visibility").
	Section(
		tinoleaf.NewSection("Storefront").
			Field(tinoleaf.NewToggle(&p.IsVisible).Label("Visible in the shop")),
	)
```

### `Form.Tabs` and `Form.Tab` {#form-tabs}

`Form.Tabs(tab1, tab2, ...)` appends tabs in display order; `Form.Tab(t)` adds one tab at a time. Do not mix top-level `Form.Section(..)` / `Form.Field(..)` with `Form.Tabs(..)`.

```go check="NewForm,NewTab,NewSection,NewTextInput,Tabs,Section,Field"
tinoleaf.NewForm().Tabs(
	tinoleaf.NewTab("details", "Details").Section(
		tinoleaf.NewSection("Basics").Field(tinoleaf.NewTextInput(&p.Name)),
	),
	tinoleaf.NewTab("options", "Options").Field(tinoleaf.NewTextInput(&p.SKU)),
)
```

## Boot-time checks {#boot-checks}

Panel boot checks stop the application if:

- A form mixes top-level sections/fields with `Tabs`/`Tab`.
- Two tabs share an `ID`, or a tab `ID` is not a valid slug (`a-z`, `0-9`, `-`).
- A tab has no sections or an empty label.
- Two tabs declare the same field name.

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_schema?page=products/create").
	AssertOK()
```

:::cards
- forms/fieldset | Fieldset | Flat titled group with its own 1–4 column grid inside a Section.
- forms/sections-and-layout | Sections and layout | Full guide to 1–4 column grids, `ColumnSpan`, and layout rules.
:::
