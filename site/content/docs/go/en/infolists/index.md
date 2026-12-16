---
title: Infolists
navTitle: Overview
sectionTitle: Infolists
description: Declare read-only record detail layouts in Go with NewInfolist, NewInfolistSection, Aside cards, and eight typed Go 1.27 entry builders.
order: 55
---

`Resource.Infolist` receives a prototype `*M` pointer and returns a `*tinoleaf.Infolist` describing the cards and read-only entries drawn on the record view page `{path}/{slug}/{key}`. Just like `Table` and `Form`, every entry accepts a struct field pointer (`&o.Code`, `&o.Total`) compiled via `db.Fields` at boot with no manual column strings.

{{go-snippet:order-infolist}}

## Infolist component library {#component-library}

:::gallery infolists

## Methods on `Infolist` {#infolist-methods}

| Method | Purpose |
| --- | --- |
| `tinoleaf.NewInfolist()` | Start an empty single-column infolist |
| `.Columns(n)` | Default number of entry columns inside main sections (`1`, `2`, or `3`; default `1`) |
| `.Section(s)` | Add a `*InfolistSection` card built with `NewInfolistSection("...")` |
| `.Entry(e)` | Append an entry to the last untitled, non-aside section (or create one) |
| `.IsEmpty()` | Returns `true` when the infolist is `nil` or declares no entries |

## Organizing cards with `InfolistSection` {#infolist-section}

`NewInfolistSection` groups entries into cards following the detail page pattern:

- **Main column and `.Aside()` sidebar:** when an infolist has both main sections and at least one `.Aside()` section, the renderer arranges them in a two-column split grid that stacks cleanly on mobile viewports.
- **Key-value rows or 2–3 column grids:** a 1-column section (and `.Aside()` by default) renders key-value rows separated by hairline dividers; 2- or 3-column sections render a responsive grid and honor `.ColumnSpanFull()` per entry.

```go check="NewInfolist,NewInfolistSection,NewTextEntry,NewMoneyEntry,Columns,Section,Description,Aside,Entry,Label,Mono,Copyable,ColumnSpanFull"
tinoleaf.NewInfolist().
	Columns(2).
	Section(
		tinoleaf.NewInfolistSection("Order details").
			Description("Read-only summary of the order.").
			Entry(tinoleaf.NewTextEntry(&o.Code).Label("Order code").Mono().Copyable()).
			Entry(tinoleaf.NewTextEntry(&o.Code).Label("Note").ColumnSpanFull()),
	).
	Section(
		tinoleaf.NewInfolistSection("Order value").
			Aside().
			Entry(tinoleaf.NewMoneyEntry(&o.Total).Label("Total")),
	)
```

| Method on `InfolistSection` | Purpose |
| --- | --- |
| `tinoleaf.NewInfolistSection(title)` | Create a titled section card (`""` for an untitled card) |
| `.Description(text)` | Optional subtitle under the section title |
| `.Aside()` | Place the section in the narrow right-hand column |
| `.Columns(n)` | Override entry columns (`1`, `2`, or `3`) for this section |
| `.Entry(e)` | Append any of the eight `Entry` builders (`NewTextEntry`, `NewNumberEntry`, `NewMoneyEntry`, `NewBadgeEntry`, `NewBooleanEntry`, `NewDateEntry`, `NewImageEntry`, `NewJSONEntry`) in declaration order |

## Startup checks (`tinoleaf.New`) {#boot-checks}

When the panel boots, `tinoleaf.New` enforces two infolist invariants automatically:

1. Every `NewTextEntry(..).Relationship(..)` must target a model registered as a `Resource` in the same panel.
2. Any resource whose `Table` calls `.ViewAction()` must declare a non-empty `Infolist`; otherwise boot fails with a clear error message.

:::cards
- resources/view-page | View page | Route `{path}/{slug}/{key}`, `ViewAction`, `_infolist` endpoint, and `CanView` enforcement.
- infolists/text-entry | TextEntry | Read-only text with monospace, copy button, placeholder, and `belongs_to` titles.
- infolists/badge-entry | BadgeEntry | Status pills mapping raw values to five semantic colors.
- infolists/image-entry | ImageEntry | Read-only same-origin image or image grid with a lightbox Dialog.
- forms/json-input | JsonInput & JsonEntry | Edit and display 2-space formatted JSON values on forms and infolists.
- resources/authorization | Authorization | Coordinate `CanViewAny`, `CanView`, `CanUpdate`, and `CanDelete`.
:::
