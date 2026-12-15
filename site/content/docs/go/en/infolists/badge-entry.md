---
title: BadgeEntry
navTitle: BadgeEntry
groupTitle: Infolist entries
description: Semantic status badge entry in Go mapping raw values to explicit StatusBadge labels across five schema.Color tones.
order: 55.4
---

`tinoleaf.NewBadgeEntry` maps raw record values to human-readable text inside `StatusBadge` across five semantic `schema.Color` tones (`ColorSuccess`, `ColorWarning`, `ColorDanger`, `ColorInfo`, `ColorNeutral`) so status is never conveyed by color alone. Unmapped values fall back to a neutral badge displaying the raw text, and `null` renders `—`.

:::showcase entry-badge

## Usage {#usage}

```go check="NewBadgeEntry,Label,Option,ColorWarning,ColorInfo,ColorSuccess,ColorDanger,ColorNeutral"
tinoleaf.NewBadgeEntry(&o.Status).
	Label("Status").
	Option("new", "Pending", schema.ColorWarning).
	Option("ship", "Shipping", schema.ColorInfo).
	Option("done", "Completed", schema.ColorSuccess).
	Option("cancel", "Cancelled", schema.ColorDanger).
	Option("draft", "Draft", schema.ColorNeutral)
```

## Options {#options}

### `NewBadgeEntry` {#new-badge-entry}

Create a badge entry from any model field pointer; values are matched as strings against declared options.

```go check="NewBadgeEntry"
tinoleaf.NewBadgeEntry(&o.Status)
```

### `Option` {#option}

Register a `(rawValue, displayLabel, schema.Color)` mapping. Chain once per status value.

```go check="NewBadgeEntry,Option,ColorWarning,ColorSuccess"
tinoleaf.NewBadgeEntry(&o.Status).
	Option("new", "Pending", schema.ColorWarning).
	Option("done", "Completed", schema.ColorSuccess)
```

### `Label`, `ColumnSpanFull` {#common}

Set the entry label and optionally span the full width of a multi-column section.

```go check="NewBadgeEntry,Label,ColumnSpanFull"
tinoleaf.NewBadgeEntry(&o.Status).
	Label("Status").
	ColumnSpanFull()
```

:::cards
- tables/badge-column | BadgeColumn | Matching status badge column on Go list tables.
- reference/icons-and-colors | Icons, colors and frames | Reference of all five `schema.Color` tokens.
:::
