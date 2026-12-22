---
title: Quick-view drawer
navTitle: Quick view
groupTitle: Guides
description: Enable the right-side quick-view drawer on a resource list page in Go with Table.QuickView(), reusing Infolist, CanView authorization, and record actions.
order: 53.5
---

The quick-view drawer opens a right-side `Drawer` (`640 px`) directly over the list page so operators can inspect record details, review fields masked on the list table, and run authorized actions without losing their active filters, page, or scroll position.

## Enable quick view on `Table` {#enable-quick-view}

Call `.QuickView()` on `*tinoleaf.Table` for any resource that declares an `Infolist`:

{{go-snippet:customer-table}}

Or declare a minimal table without adding a separate `ViewAction`:

```go check="NewTable,NewTextColumn,QuickView,NewInfolist,NewInfolistSection,NewTextEntry"
Table: func(c *models.Customer) *tinoleaf.Table {
	return tinoleaf.NewTable().
		Column(tinoleaf.NewTextColumn(&c.Name).Label("Customer")).
		QuickView()
},
Infolist: func(c *models.Customer) *tinoleaf.Infolist {
	return tinoleaf.NewInfolist().Section(
		tinoleaf.NewInfolistSection("Customer profile").
			Entry(tinoleaf.NewTextEntry(&c.Name).Label("Name")),
	)
},
```

- **Off by default:** when `.QuickView()` is not called, `_schema`, `_rows`, and `_infolist` emit the exact same JSON as before.
- **Boot check:** startup fails if `.QuickView()` is enabled on a resource with no declared `Infolist` entries.
- **Embedded tables:** `quick_view` is automatically stripped when a table is embedded in a `RelationManager` or `CustomPage` `PageTable`.

## Navigation, keyboard, and `?preview=<key>` {#navigation-keyboard}

- **Open the drawer:** click the row **Quick view** icon button (shown only on rows where `_can.view` is `true`), or focus a table row `<tr>` and press **`Space`** (never hijacked from inputs, selects, buttons, checkboxes, or inline cell editors).
- **Previous / next within the current page:** the drawer header provides **Previous record** and **Next record** buttons (plus `Alt+↑` / `Alt+↓`) to step across viewable rows on the current page.
- **Browser history:** opening from the list pushes one history entry (`?preview=<key>`) so browser Back or closing the drawer returns cleanly to the list; stepping between records replaces the URL in place so a single Back closes the drawer. Reloading or sharing a `?preview=<key>` URL opens directly to that record.

## Authorization, masked data, and actions {#authorization-actions}

- **Same policy model as the view page:** each preview performs one lightweight `GET {path}/_infolist/{resource}/{key}` request (the `infolist` layout is embedded in the list page `_schema`). The server enforces `CanViewAny` (`403`), `Query` (`404`), and `CanView` (`403`) before computing `title` and `actions`.
- **No hidden or masked field leaks:** `_rows` keeps masked columns (`.MaskVNPhone()`, `.MaskVNID()`) masked with no raw values added. `_infolist` projects only declared `Infolist` entries; omitted fields never leak anywhere in the response, including `title`.
- **Record actions:** permitted `HeaderActions` (omitted for trashed records) appear in the drawer footer and forward `expected_version` when `ConflictCheck` is enabled. After an action completes, both the drawer and table refresh.

:::cards
- infolists | View page (Infolist) | Declare read-only sections and entries shared by the view page and quick-view drawer.
- tables/columns | Columns | Mask phone numbers and national IDs on list tables.
- actions | Actions | Declare `HeaderActions` gated by `CanRun`.
:::
