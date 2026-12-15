---
title: BooleanEntry
navTitle: BooleanEntry
groupTitle: Infolist entries
description: Read-only boolean entry for BoolValue fields in Go rendering localized Yes/No or custom true/false status badges.
order: 55.5
---

`tinoleaf.NewBooleanEntry` accepts a boolean field pointer (`BoolValue`: `bool` or `*bool`) and renders a read-only `StatusBadge` (`ok` when true, `off` when false). By default it uses the panel locale (`Có` / `Không` in Vietnamese, `Yes` / `No` in English), or domain labels via `.TrueLabel(..)` and `.FalseLabel(..)`.

:::showcase entry-boolean

## Usage {#usage}

```go check="NewInfolistSection,NewBooleanEntry,Entry,Label,TrueLabel,FalseLabel"
tinoleaf.NewInfolistSection("Visibility").
	Entry(
		tinoleaf.NewBooleanEntry(&p.IsVisible).
			Label("Storefront").
			TrueLabel("Visible").
			FalseLabel("Hidden"),
	)
```

## Options {#options}

### `NewBooleanEntry` {#new-boolean-entry}

Create a boolean entry from a `BoolValue` field pointer (`bool` or `*bool`). Non-boolean fields fail `go build`.

```go check="NewBooleanEntry"
tinoleaf.NewBooleanEntry(&p.IsVisible)
```

### `TrueLabel` and `FalseLabel` {#custom-labels}

Customize the text rendered for `true` and `false`. Omit to use the panel's localized `Yes` / `No` defaults.

```go check="NewBooleanEntry,TrueLabel,FalseLabel"
tinoleaf.NewBooleanEntry(&p.IsVisible).
	TrueLabel("Visible").
	FalseLabel("Hidden")
```

### `Label`, `ColumnSpanFull` {#common}

Set the entry label and optionally span the full width of a multi-column section.

```go check="NewBooleanEntry,Label,ColumnSpanFull"
tinoleaf.NewBooleanEntry(&p.IsVisible).
	Label("Storefront").
	ColumnSpanFull()
```

:::cards
- tables/toggle-column | ToggleColumn | Read-only boolean switch column on Go list tables.
- forms/toggle | Toggle | Editable boolean switch field on Go resource forms.
:::
