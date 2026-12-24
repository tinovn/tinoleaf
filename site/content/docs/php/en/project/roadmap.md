---
title: Roadmap
navTitle: Roadmap
description: Full feature scope of Tinoleaf PHP 0.4.5 (schema 1.25) and planned follow-up work.
order: 132
---

This page summarizes what shipped in Tinoleaf PHP `0.4.5` (`v0.4.5`, `schema/v1` `1.25`, aligned with Rust `v0.4.5` and Go `go/v0.4.5`) alongside planned next steps.

## Shipped in 0.4.5 {#shipped-in-0-4-5}

- **Tables:** `->hideBelow(Breakpoint::Xl)` leaves a column out of a table below `1280 px`; it stays on phone cards, in the CSV file, and in the column menu. Schema `v1.25`. (`CHANGELOG.md`)

## Shipped in 0.4.4 {#shipped-in-0-4-4}

- **Tables:** a list that fails to load no longer keeps the total and the ticked rows of the answer before it. (`CHANGELOG.md`)

## Shipped in 0.4.3 {#shipped-in-0-4-3}

- **Tables:** `TextColumn::minWidth(px)` keeps room for the second line under a name. (`CHANGELOG.md`)
- **Trash:** a record in the trash can only be read until it is restored: its form, its relations, and the actions that run. Schema `v1.24`. (`CHANGELOG.md`)

## Shipped in 0.4.2 {#shipped-in-0-4-2}

- **Tables and record pages:** `TextColumn::lines(..)` wraps a column that must be read up to 2 to 4 lines, `TextColumn::externalUrl()` links to other sites, and `Panel::emptyEntryText(..)` sets the text of empty entries. Empty cells sort last on every database, and a record in the trash can no longer be edited. Schema `v1.23`; the other additions of `0.4.2` are in the Rust version. (`CHANGELOG.md`)

## Shipped in 0.4.1 {#shipped-in-0-4-1}

- **Tables:** `ToggleColumn::editable()` saves a switch pressed in the table, `BadgeColumn::plain()` shows a label as plain text, and date filters can be relative to today. Names in wide tables keep a readable width. Schema `v1.22`; the other additions of `0.4.1` are in the Rust version. (`CHANGELOG.md`)

## Shipped in 0.4.0 {#shipped-in-0-4-0}

- **Schema `v1.21`:** types for app components, tabs, count colors, and home pages, and the same renderer as the Rust version, where the builders for them are. (`CHANGELOG.md`)

## Shipped in 0.3.3 {#shipped-in-0-3-3}

- **Business numbers above a list:** `Resource::listKpis` shows one to six fixed figures over the whole scoped query, loaded with one SQL query; a figure can open its filter tab, and up to two charts sit in a section that loads only when opened. (`CHANGELOG.md`)
- **Quick view:** `Table::quickView()` opens a record in a side drawer over the list, by button or with `Space`, with previous / next and the record's own actions. The address keeps the open record. (`CHANGELOG.md`)
- **Forms:** a warning before leaving with unsaved input (opt out with `Form::unsavedWarning(false)`), sign-in again in another tab without losing it, a save bar that follows long forms (`Form::floatingSaveBar(false)`), **Save and add another** (`Resource::$createAnother`, `->keepOnCreateAnother()`), choice buttons (`Radio::buttons()`), character counters, and file limits shown under upload fields. (`CHANGELOG.md`)

## Shipped in 0.3.2 {#shipped-in-0-3-2}

- **Warning when two people edit the same record:** `Resource::$conflictCheck` turns on version checks for forms, relation dialogs, inline cells, and single-record actions. The second save opens a comparison of both sides instead of overwriting; keeping your version sends only the fields you changed. No extra database column. (`CHANGELOG.md`)
- **Vietnamese business data:** money in words (`->inWords()`), server-side checks for tax codes, 12-digit citizen IDs, and phone numbers (`->vnTaxCode()`, `->vnIdCard()`, `->vnPhone()`), masked columns on every list, search, and CSV path (`->maskVnId()`, `->maskVnPhone()`, `->mask(..)`) with a separate permission for original values (`CsvExport::canExportUnmasked(..)`), and lunar dates computed at `UTC+7` (`->lunar()`). (`CHANGELOG.md`)
- **Charts:** ring charts (`ChartWidget::donut()`), a chart / table switch (`->tableView()`), CSV download (`->csvDownload()`), and small trend lines on stat cards (`StatValue::sparkline(..)`). (`CHANGELOG.md`)

## Shipped in 0.3.1 {#shipped-in-0-3-1}

- **Panel appearance:** `Panel::appearance(Appearance::make()->palette(..)->font(..)->corners(..)->userChoice())` sets one of eight colour palettes, a self-hosted Vietnamese-ready font, and a corner style per panel; with user choice on, the account menu opens an **Appearance** drawer that saves each choice in the browser. Dark surfaces follow the palette. (`CHANGELOG.md`)

## Shipped in 0.3.0 {#shipped-in-0-3-0}

- **Custom pages, dashboard period selector, and `belongs_to` sort & search:** `Panel::customPage(CustomPage::make(..))` composes standalone pages from widget groups, narrowed resource tables (`PageTable`), and custom forms (`PageForm`); `Panel::dashboardPeriod(DashboardPeriod::standard() | make())` adds preset and custom ranges with previous-period comparison (`ResolvedPeriod`, `StatValue::previousValue`, `comparePrevious`); `TextColumn::relationship` / `belongsTo` supports `->sortable()` and accent-insensitive `->searchable()` scoped by target `Resource::query($user)` across SQLite, PostgreSQL, and MySQL. Schema `v1.14` (`CHANGELOG.md`).
- **Date-range filters, sentence advanced filters, customizable tables, and inline cell editing:** `DateRangeFilter` with presets and timezone-aware ranges, `Table::advancedFilters()` / `AdvancedFilterField` composable `all`/`any` rules (`?rules=`), `Table::customizable()` with column order/visibility/density (`Panel::tablePreferences()` + auto-registered `tinoleaf_table_preferences` migration), and `->editable()` popover editing on `TextColumn`, `NumberColumn`, `MoneyColumn`, and `BadgeColumn` (`PATCH _records/{resource}/{key}/_cell`). Schema `v1.15` (`CHANGELOG.md`).
- **Shortcuts bar (tabs with async counts & saved views), forgot/reset password, and column summaries:** `Table::tab(TableTab::all|make)` with async `_tab-counts` and personal/team-shared `Panel::savedViews(SavedViews::make())` (`tinoleaf_saved_views` migration); `Panel::passwordReset(PasswordReset::make())` with enumeration-safe HMAC-signed reset links (`PasswordResetMail`); and `MoneyColumn` / `NumberColumn` `->sum()` / `->avg()` / `->min()` / `->max()` with an instant client-side selection summary bar and full-table toggle. Renderer updated to tino-ui `2.21.0`. Schema `v1.16`–`v1.17` (`CHANGELOG.md`).

## Shipped in 0.2.13 {#shipped-in-0-2-13}

- **Laravel PHP edition (`tinovn/tinoleaf`):** `PanelProvider`, `Panel`, `Resource`, multiple panels, `brandColor` & `chromeColor`, `logo`, `loginScene`, `loginHero`, `compactTopbar`, `contextPicker`, `navigationGroup`, `cluster` / `clusterSection`, `staffArea`, `environmentLabel`, `userRoles`, 7 column builders, 2 filters, drag `reorderable`, 15 form components including 2-level `Repeater`, `optionsUsing` / `dependsOn`, `visibleWhen` / `disabledWhen`, `Tab` / `Section` / `Fieldset`, 8 infolist entries, row/header/bulk/link actions + `fillForm`, CSV export/import, `HasManyRelation` & `BelongsToManyRelation` (`hiddenOnEdit`, `allowOnView`, `emptyAction`), `StatsWidget`, `TableWidget`, `ChartWidget`, deny-by-default Laravel Policies, pervasive `Resource::query($user)`, `SoftDeletes` trash lifecycle, 3-database Vietnamese search (`SqliteFold`, `translate`, `replace`), magic-byte verified `FileUpload`, `PanelNotification`, profile + TOTP 2FA + `TotpSecretCipher` + `Tinoleaf::verifyTotp()` + `RequestContext::current()`, 6 Artisan commands, prebuilt `php/dist` served at `/vendor/tinoleaf/`, `php/examples/shop`, and CI on SQLite / PostgreSQL 18 / MySQL 8.4 (`CHANGELOG.md`).
- **PHP hardening fixes:** `403` on create/update for resources without a form; `RateLimiter` store resolution (`null` fails boot, `array` warns, TOTP step-up refuses database cache inside a transaction); `context_picker` middleware coverage; permission checked before reading body on custom actions; strict JSON object validation and `±(2^53−1)` safe integer bounds; `DateTimePicker` instant preservation across offsets and `app.timezone`; field builder rules merged with `Resource::rules()`; `BelongsToMany` pivot subqueries; exact `Cache-Control: no-store` (`CHANGELOG.md`).

## Shipped in 0.2.12 (Rust & Go, included in PHP 0.2.13) {#shipped-in-0-2-12}

- **Compact top bar, custom sign-in hero, and working-context picker:** `compactTopbar()`, `loginHero()`, and `contextPicker()` with matching boot checks, plus renderer tino-ui 2.20.0. Schema `v1.13` (`CHANGELOG.md`).

## Planned after 0.3 {#planned}

- **Later and cross-edition parity:** `simplePaginate`, accent folding beyond Vietnamese letters, per-row relationship aggregate (`withCount`, `withSum`) and computed columns, server-side widget query caching, known-device cookies or unlock commands for the `50 / hour` account rate limit, and keeping `schema/v1` and the shared React renderer aligned across PHP (`tinovn/tinoleaf`), Go, and Rust (`README.md` §Roadmap, `CHANGELOG.md`).
- **Under consideration, no date:** multi-tenancy (`{path}/{tenant}/...`), real-time collaboration (WebSocket / SSE), external plugin packaging, public REST / GraphQL generation, built-in AI assistant. Ideas only, not commitments (`README.md` §Roadmap).

:::cards
- project | Project overview | Review the current compatibility matrix across PHP, Go, and Rust.
- project/limitations | Known limitations in 0.4 | Current accepted boundaries in `0.4.0`.
:::
