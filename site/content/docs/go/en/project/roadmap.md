---
title: Roadmap
navTitle: Roadmap
description: Shipped Tinoleaf go/v0.2.0 to go/v0.4.5 milestones and planned capabilities after go/v0.4.5, compiled directly from README.md, go/README.md, CHANGELOG.md, and docs/quyet-dinh.md.
order: 132
---

This page tracks what shipped in `go/v0.2.0` to `go/v0.4.5` (synchronized with Rust `v0.4.5` and PHP `v0.4.5`) and what remains planned for future releases. Each item cites the repository source where it is recorded.

## Shipped in go/v0.4.5 {#shipped-in-0-4-5}

- **Tables:** `.HideBelow(schema.BreakpointXl)` leaves a column out of a table below `1280 px`; it stays on phone cards, in the CSV file, and in the column menu. Schema `v1.25`. (`CHANGELOG.md`)

## Shipped in go/v0.4.4 {#shipped-in-0-4-4}

- **Tables:** a list that fails to load no longer keeps the total and the ticked rows of the answer before it. (`CHANGELOG.md`)

## Shipped in go/v0.4.3 {#shipped-in-0-4-3}

- **Tables:** `TextColumn.MinWidth(px)` keeps room for the second line under a name. (`CHANGELOG.md`)
- **Trash:** a record in the trash can only be read until it is restored: its form, its relations, and the actions that run. Schema `v1.24`. (`CHANGELOG.md`)

## Shipped in go/v0.4.2 {#shipped-in-0-4-2}

- **Tables and record pages:** `TextColumn.Lines(..)` wraps a column that must be read up to 2 to 4 lines, `TextColumn.ExternalURL()` links to other sites, and `Panel.EmptyEntryText(..)` sets the text of empty entries. Empty cells sort last on every database, and a record in the trash can no longer be edited. Schema `v1.23`; the other additions of `0.4.2` are in the Rust version. (`CHANGELOG.md`)

## Shipped in go/v0.4.1 {#shipped-in-0-4-1}

- **Tables:** `ToggleColumn.Editable()` saves a switch pressed in the table, `BadgeColumn.Plain()` shows a label as plain text, and date filters can be relative to today. Names in wide tables keep a readable width. Schema `v1.22`; the other additions of `0.4.1` are in the Rust version. (`CHANGELOG.md`)

## Shipped in go/v0.4.0 {#shipped-in-0-4-0}

- **Schema `v1.21`:** types for app components, tabs, count colors, and home pages, and the same renderer as the Rust version, where the builders for them are. (`CHANGELOG.md`)

## Shipped in go/v0.3.3 {#shipped-in-0-3-3}

- **Business numbers above a list:** `Resource.ListKPIs` shows one to six fixed figures over the whole scoped query, loaded with one SQL query; a figure can open its filter tab, and up to two charts sit in a section that loads only when opened. (`CHANGELOG.md`)
- **Quick view:** `Table.QuickView()` opens a record in a side drawer over the list, by button or with `Space`, with previous / next and the record's own actions. The address keeps the open record. (`CHANGELOG.md`)
- **Forms:** a warning before leaving with unsaved input (opt out with `Form.UnsavedWarning(false)`), sign-in again in another tab without losing it, a save bar that follows long forms (`Form.FloatingSaveBar(false)`), **Save and add another** (`Resource.CreateAnother`, `.KeepOnCreateAnother()`), choice buttons (`Radio.Buttons()`), character counters, and file limits shown under upload fields. (`CHANGELOG.md`)

## Shipped in go/v0.3.2 {#shipped-in-0-3-2}

- **Warning when two people edit the same record:** `Resource.ConflictCheck` turns on version checks for forms, relation dialogs, inline cells, and single-record actions. The second save opens a comparison of both sides instead of overwriting; keeping your version sends only the fields you changed. No extra database column. (`CHANGELOG.md`)
- **Vietnamese business data:** money in words (`.InWords()`), server-side checks for tax codes, 12-digit citizen IDs, and phone numbers (`.VNTaxCode()`, `.VNIDCard()`, `.VNPhone()`), masked columns on every list, search, and CSV path (`.MaskVNID()`, `.MaskVNPhone()`, `.Mask(..)`) with a separate permission for original values (`CanExportUnmasked(..)`), and lunar dates computed at `UTC+7` (`.Lunar()`). (`CHANGELOG.md`)
- **Charts:** ring charts (`ChartWidget.Donut()`), a chart / table switch (`.TableView(true)`), CSV download (`.CSVDownload(true)`), and small trend lines on stat cards (`StatValue.Sparkline(..)`). (`CHANGELOG.md`)

## Shipped in go/v0.3.1 {#shipped-in-0-3-1}

- **Panel appearance:** `Panel.Appearance(NewAppearance().Palette(..).Font(..).Corners(..).UserChoice())` sets one of eight colour palettes, a self-hosted Vietnamese-ready font, and a corner style per panel; with user choice on, the account menu opens an **Appearance** drawer that saves each choice in the browser. Dark surfaces follow the palette. (`CHANGELOG.md`)

## Shipped in go/v0.3.0 {#shipped-in-0-3-0}

- **Custom pages, dashboard period selector, and `belongs_to` sort & search:** `Panel.CustomPage(NewCustomPage[U](..))` composes standalone pages from widget groups, narrowed resource tables (`NewPageTable`), and custom forms (`NewPageForm`); `Panel.DashboardPeriod(StandardDashboardPeriod() | NewDashboardPeriod())` adds preset and custom ranges with previous-period comparison (`PeriodFromContext`, `StatValue.PreviousValue`, `ComparePrevious`); `TextColumn.Relationship` / `BelongsTo` supports `.Sortable()` and accent-insensitive `.Searchable()` scoped by target `Query` across SQLite, PostgreSQL, and MySQL. Schema `v1.14` (`CHANGELOG.md`).
- **Date-range filters, sentence advanced filters, customizable tables, and inline cell editing:** `NewDateRangeFilter` with presets and timezone-aware ranges, `Table.AdvancedFilters()` / `New*FilterField` composable `all`/`any` rules (`?rules=`), `Table.Customizable()` with column order/visibility/density (`Panel.TablePreferences()` + `CreateTablePreferencesTable`), and `.Editable()` popover editing on `TextColumn`, `NumberColumn`, `MoneyColumn`, and `BadgeColumn` (`PATCH _records/{resource}/{key}/_cell`). Schema `v1.15` (`CHANGELOG.md`).
- **Shortcuts bar (tabs with async counts & saved views), forgot/reset password, and column summaries:** `Table.Tab(NewAllTableTab|NewTableTab)` with async `_tab-counts` and personal/team-shared `Panel.SavedViews(NewSavedViews())` (`CreateSavedViewsTable`); `Panel.PasswordReset(NewPasswordReset())` with enumeration-safe HMAC-signed reset links; and `MoneyColumn` / `NumberColumn` `.Sum()` / `.Avg()` / `.Min()` / `.Max()` with an instant client-side selection summary bar and full-table toggle. Renderer updated to tino-ui `2.21.0`. Schema `v1.16`–`v1.17` (`CHANGELOG.md`).

## Shipped in go/v0.2.13 {#shipped-in-0-2-13}

- **Synchronized release with Laravel PHP (`v0.2.13`):** tagged alongside the new Laravel PHP edition (`tinovn/tinoleaf`); same scope as `go/v0.2.12` (no Go code change), schema `v1.13` unchanged (`CHANGELOG.md`).

## Shipped in go/v0.2.12 {#shipped-in-0-2-12}

- **Compact top bar, custom sign-in hero, and working-context picker:** `Panel.CompactTopbar()`, `Panel.LoginHero(NewLoginHero(..))`, and `Panel.ContextPicker(NewContextPicker(..))` with matching boot checks and `go/examples/shop` `/admin` demo wiring; renderer updated to tino-ui 2.20.0. Schema `v1.13` (`CHANGELOG.md`).

## Shipped in go/v0.2.11 {#shipped-in-0-2-11}

- **Fix:** a long page title stays on two lines beside the header actions, or the actions move below it (tino-ui 2.19.2). Schema `v1.12` unchanged.

## Shipped in go/v0.2.10 {#shipped-in-0-2-10}

- **Fix:** a page header with many actions keeps a readable title; the actions move to their own row below it (tino-ui 2.19.1). Schema `v1.12` unchanged.

## Shipped in go/v0.2.9 {#shipped-in-0-2-9}

- **Maintenance:** tino-ui 2.19.0 in the renderer (the calendar stays in the main bundle) and vite 8.3.7 for a dev-server advisory. Schema `v1.12` unchanged.

## Shipped in go/v0.2.8 {#shipped-in-0-2-8}

- **Hooks for host apps:** encrypt the TOTP secret with the app's own key service, ask the signed-in user for a fresh code before a sensitive action (sharing the sign-in's single-use and guess limits), and read the request context (user, roles, client IP and port, request id) in actions and write hooks. Schema `v1.12` unchanged.

## Shipped in go/v0.2.7 {#shipped-in-0-2-7}

- **Menu clusters, compact filters, hero fill:** `Cluster` / `ClusterSection` group low-traffic resources under one menu item with a sub-navigation; lists with two or more select filters show them behind one "Bộ lọc" button; a stretched `area_hero` chart fills its card; the sidebar logo lines up with the menu icons. Schema `v1.12` (`CHANGELOG.md`).

## Shipped in go/v0.2.6 {#shipped-in-0-2-6}

- **Leaf scene on a branded login, themed hero chart:** `LoginScene()` keeps the 3D leaf scene on the login hero when the panel has a logo; the logo stays in the header. The `area_hero` chart takes the panel frame or brand colour. Schema `v1.11` (`CHANGELOG.md`).

## Shipped in go/v0.2.5 {#shipped-in-0-2-5}

- **Equal-height dashboard rows:** a `main` and a `side` widget sharing a row stretch to the row height; empty and error states sit in the middle of the extra space. Renderer only, schema `v1.10` unchanged.

## Shipped in go/v0.2.4 {#shipped-in-0-2-4}

- **Frame colour, link actions and empty states:** a panel frame colour for the sidebar and top bar with derived AA tokens in light and dark mode and a matching login art (`ChromeColor`); record actions that are plain same-origin links on rows and on view and edit page headers, optionally in a new tab (`URL`, `NewTab`); relation managers shown only on the view page (`HiddenOnEdit`); a link button in a table's empty state, static or computed from the parent record (`EmptyAction`). Schema `v1.10` (`CHANGELOG.md`).

## Shipped in go/v0.2.3 {#shipped-in-0-2-3}

- **Dependent choices and links:** choices computed on the server from the rest of the form (`OptionsUsing`, `DependsOn`), checked again on save, in forms, repeater items and action dialogs; same-origin links and downloads on text columns and entries (`URL`, `Download`); a relationship multi-select in an action dialog no longer gets `404`. Schema `v1.9` (`CHANGELOG.md`).

## Shipped in go/v0.2.2 {#shipped-in-0-2-2}

- **Form builder pieces:** a `NewRepeater` field for lists of items edited on one screen (two levels, server-owned item keys and locks), rows reordered by drag and drop or the keyboard on tables and relation managers (`Reorderable`, `BeforeReorder`, `_reorder`), fields shown by another field's value (`VisibleWhen`, also in relation forms and action dialogs), and actions that fill the edit form with one-step undo (`FillForm`). Schema `v1.8` (`CHANGELOG.md`).

## Shipped in go/v0.2.1 {#shipped-in-0-2-1}

- **Gaps found while building a real panel:** text columns cut to a set length with the full text on hover and keyboard focus (`Limit`), fields locked by another field's value (`DisabledWhen`, ignored by the server while locked), a JSON field and entry, filter defaults, a narrowing query on table widgets, and resources hidden from the menu; the server also never writes a disabled field. Schema `v1.7` (`CHANGELOG.md`).

## Shipped in go/v0.2.0 {#shipped-in-0-2-0}

- **PostgreSQL and MySQL with Vietnamese search:** uniform accent-insensitive Vietnamese search on SQLite (`go/sqlitefold`), PostgreSQL (`translate`, no `unaccent` extension required), and MySQL / MariaDB (`replace()`), NFKD-normalized login rate-limit keys, and multi-database suites via `TINOLEAF_TEST_DATABASE_URL` (`CHANGELOG.md`, `go/README.md`, `docs/quyet-dinh.md` §2, §13).
- **Actions, view pages, array fields, and form layouts:** custom row, header, and bulk actions with confirmation and typed dialog forms, read-only view pages with infolists, `NewMultiSelect` / `NewMultiSelectRelation`, `NewCheckboxList`, `NewRadio`, `NewTagsInput`, and 1–4 column grids with `NewTab` and `NewFieldset` (`schema/v1` `1.2`–`1.4`, `CHANGELOG.md`).
- **Soft deletes, relation managers, CSV, global search, and charts:** soft deletes with trash/restore/force-delete, `NewChartWidget`, `NewHasMany` and `NewBelongsToMany` relation managers, CSV export and import, panel-wide global search (`⌘K`), and Vietnamese translation of all 138 default validation templates (`schema/v1` `1.3`–`1.4`, `CHANGELOG.md`).
- **Uploads, multiple panels, notifications, profile, and 2FA:** staged file and image uploads with magic-byte verification, multiple panels per user type in `tinoleaf.New(panels...)` with custom brand colours, database notification inbox, profile page with password changes, TOTP two-step sign-in (`tinoleaf:reset-2fa`), signed-in sessions, and staff area (`schema/v1` `1.5`–`1.6`, `CHANGELOG.md`).
- **Synchronized Rust and Go releases:** `go/v0.2.0` and `v0.2.0` ship the same feature set, `schema/v1` `1.6` contract, and byte-identical embedded renderer (`go/README.md`, `README.md`, `CHANGELOG.md`).

## Planned after go/v0.4 {#planned-after-0-4-0}

- **Later and cross-edition parity:** simple pagination, accent folding beyond Vietnamese letters, per-row relationship aggregate (`withCount`, `withSum`) and computed columns, server-side widget query caching, safe integer caps in Go and Rust, known-device cookie or account-unlock command, and keeping Go parity with future `go.laravel.com`, Rust, and PHP releases (`README.md` §Roadmap, `go/README.md`, `CHANGELOG.md`, `docs/quyet-dinh.md`).
- **Under consideration, no date:** multi-tenancy (`{path}/{tenant}/...`), real-time collaboration (WebSocket / SSE), third-party plugin packaging, public REST / GraphQL API generation, built-in AI assistant. These are ideas, not commitments (`README.md` §Roadmap).

:::cards
- project | Project overview | Check current `go/v0.4.0` and `v0.4.0` compatibility.
- project/limitations | Known limitations in 0.4 | Review current `go/v0.4.0` boundaries and workarounds.
:::
