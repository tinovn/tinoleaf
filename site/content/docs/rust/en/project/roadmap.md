---
title: Roadmap
navTitle: Roadmap
description: Shipped Tinoleaf 0.2.0 to 0.4.5 milestones and planned capabilities after 0.4.5, compiled directly from README.md, CHANGELOG.md, and docs/quyet-dinh.md.
order: 132
---

This page tracks what shipped in `0.2.0` to `0.4.5` (`v0.4.5` and `go/v0.4.5`) and what remains planned for future releases. Each item cites the repository source where it is recorded.

## Shipped in 0.4.5 {#shipped-in-0-4-5}

- **Tables:** `.hide_below(Breakpoint::Xl)` leaves a column out of a table below `1280 px`; it stays on phone cards, in the CSV file, and in the column menu. Schema `v1.25`. (`CHANGELOG.md`)

## Shipped in 0.4.4 {#shipped-in-0-4-4}

- **Tables:** `Table::try_search_using(..)` is a search that may fail: the list shows the text of a `UserMessage` with a button to try again, not "No results". (`CHANGELOG.md`)

## Shipped in 0.4.3 {#shipped-in-0-4-3}

- **Page tabs:** `Panel::flush_tabs()` draws the same bar above every page of a group, and it keeps its place from page to page. (`CHANGELOG.md`)
- **Tables:** `TextColumn::min_width(px)` keeps room for the second line under a name. (`CHANGELOG.md`)
- **Trash:** a record in the trash can only be read until it is restored: its form, its relations, and the actions that run. Schema `v1.24`. (`CHANGELOG.md`)

## Shipped in 0.4.2 {#shipped-in-0-4-2}

- **Record pages:** `Infolist::tile(..)`, `.badge(..)`, `.subtitle(..)`, and `.facts([..])` put an icon, the status, and key values in the header; `Infolist::relation_tabs()` turns relations into tabs, and `RelationManager::app(..)` adds a React component of your own; `InfolistSection::related(..)` shows another record. (`CHANGELOG.md`)
- **Tables:** `.note(..)` on every column, `TextColumn::description_related(..)`, `.tile(..)`, `.month()`, `.lines(n)`, and `.external_url()`; `FilterField::contains_using(..)` answers an advanced filter with your own condition. Empty cells sort last on every database. (`CHANGELOG.md`)
- **React components of the app:** `TabRowActions` puts buttons at the end of the row of page tabs, and `useRouter().refresh()` loads the data of the page again in place. Schema `v1.23`. (`CHANGELOG.md`)

## Shipped in 0.4.1 {#shipped-in-0-4-1}

- **Tables:** `Table::search_using(..)` searches with your own indexed condition and `Table::search_placeholder(..)` sets the text of the search box; `TableTab::default_sort(..)` orders a tab; `ToggleColumn::editable()` saves a switch pressed in the table; `BadgeColumn::plain()` shows a label as plain text; date filters can be relative to today. Names in wide tables keep a readable width. (`CHANGELOG.md`)
- **Apps that write through another service:** `Resource::TRANSACTIONAL = false` and `CsvExport::on_exported(..)`. (`CHANGELOG.md`)
- **Sign-in page and frame:** `Panel::login_footer(..)`, `Panel::hide_staff_badge()`, and `Panel::single_locale()`. Schema `v1.22`. (`CHANGELOG.md`)

## Shipped in 0.4.0 {#shipped-in-0-4-0}

- **React components of the app:** `CustomPage::app(component, props)` and `AppEntry` draw your own component on a custom page, a record's view page, and the quick view; `CustomPage::full()` gives a page the whole area under the top bar. Build them into your own bundle with the renderer package. (`CHANGELOG.md`)
- **Pages as tabs and a home page per user:** `Panel::tabs(..)` puts several pages behind one menu item, `Panel::home(|user| ..)` picks the page each user starts on, and `navigation_badge_color(..)` colors the menu counts. (`CHANGELOG.md`)
- **Sign-in through another service:** `Panel::sign_in(provider)` with the `SignInProvider` trait checks the password and the code elsewhere; attempt limits and session rules stay. `Panel::content_sources(..)` adds sources to the Content Security Policy. (`CHANGELOG.md`)
- **`laravel-rust` `0.5`:** required from this version. Schema `v1.21`. (`CHANGELOG.md`)

## Shipped in 0.3.3 {#shipped-in-0-3-3}

- **Business numbers above a list:** `Resource::list_kpis` shows one to six fixed figures over the whole scoped query, loaded with one SQL query; a figure can open its filter tab, and up to two charts sit in a section that loads only when opened. (`CHANGELOG.md`)
- **Quick view:** `Table::quick_view()` opens a record in a side drawer over the list, by button or with `Space`, with previous / next and the record's own actions. The address keeps the open record. (`CHANGELOG.md`)
- **Forms:** a warning before leaving with unsaved input (opt out with `Form::unsaved_warning(false)`), sign-in again in another tab without losing it, a save bar that follows long forms (`Form::floating_save_bar(false)`), **Save and add another** (`Resource::CREATE_ANOTHER`, `.keep_on_create_another()`), choice buttons (`Radio::buttons()`), character counters, and file limits shown under upload fields. (`CHANGELOG.md`)

## Shipped in 0.3.2 {#shipped-in-0-3-2}

- **Warning when two people edit the same record:** `Resource::CONFLICT_CHECK` turns on version checks for forms, relation dialogs, inline cells, and single-record actions. The second save opens a comparison of both sides instead of overwriting; keeping your version sends only the fields you changed. No extra database column. (`CHANGELOG.md`)
- **Vietnamese business data:** money in words (`.in_words()`), server-side checks for tax codes, 12-digit citizen IDs, and phone numbers (`.vn_tax_code()`, `.vn_id_card()`, `.vn_phone()`), masked columns on every list, search, and CSV path (`.mask_vn_id()`, `.mask_vn_phone()`, `.mask(..)`) with a separate permission for original values (`CsvExport::can_export_unmasked(..)`), and lunar dates computed at `UTC+7` (`.lunar()`). (`CHANGELOG.md`)
- **Charts:** ring charts (`ChartWidget::donut()`), a chart / table switch (`.table_view(true)`), CSV download (`.csv_download(true)`), and small trend lines on stat cards (`StatValue::sparkline(..)`). (`CHANGELOG.md`)

## Shipped in 0.3.1 {#shipped-in-0-3-1}

- **Panel appearance:** `Panel::appearance(Appearance::make().palette(..).font(..).corners(..).user_choice())` sets one of eight colour palettes, a self-hosted Vietnamese-ready font, and a corner style per panel; with user choice on, the account menu opens an **Appearance** drawer that saves each choice in the browser. Dark surfaces follow the palette. (`CHANGELOG.md`)

## Shipped in 0.3.0 {#shipped-in-0-3-0}

- **Custom pages, dashboard period selector, and `belongs_to` sort & search:** `Panel::custom_page(CustomPage::make(..))` composes standalone pages from widget groups, narrowed resource tables (`PageTable`), and custom forms (`PageForm`); `Panel::dashboard_period(DashboardPeriod::standard() | new())` adds preset and custom time ranges with previous-period comparison (`StatValue::previous_value`, `compare_previous`); `TextColumn::relationship` / `belongs_to` supports `.sortable()` and accent-insensitive `.searchable()` scoped by target `query(user)` across SQLite, PostgreSQL, and MySQL. Schema `v1.14` (`CHANGELOG.md`).
- **Date-range filters, sentence advanced filters, customizable tables, and inline cell editing:** `DateRangeFilter` with presets and timezone-aware ranges, `Table::advanced_filters()` / `FilterField` composable `all`/`any` rules (`?rules=`), `Table::customizable()` with column order/visibility/density (`Panel::table_preferences()` + `tinoleaf::table_preferences::create_table`), and `.editable()` popover editing on `TextColumn`, `NumberColumn`, `MoneyColumn`, and `BadgeColumn` (`PATCH _records/{resource}/{key}/_cell`). Schema `v1.15` (`CHANGELOG.md`).
- **Shortcuts bar (tabs with async counts & saved views), forgot/reset password, and column summaries:** `Table::tab(TableTab::all|make)` with async `_tab-counts` and personal/team-shared `Panel::saved_views(SavedViews::make())` (`tinoleaf::saved_views::create_table`); `Panel::password_reset(PasswordReset::make())` with enumeration-safe HMAC-signed reset links; and `MoneyColumn` / `NumberColumn` `.sum()` / `.avg()` / `.min()` / `.max()` with an instant client-side selection summary bar and full-table toggle. Renderer updated to tino-ui `2.21.0`. Schema `v1.16`–`v1.17` (`CHANGELOG.md`).

## Shipped in 0.2.13 {#shipped-in-0-2-13}

- **Laravel PHP edition (`tinovn/tinoleaf`):** full Laravel `^13.0` / PHP `^8.4` edition in the same repository with feature parity with Rust and Go `0.2.12`/`0.2.13`, byte-identical embedded renderer (`php/dist` served at `/vendor/tinoleaf/` without `vendor:publish`), six Artisan commands, `php/examples/shop`, CI on SQLite / PostgreSQL 18 / MySQL 8.4, English and Vietnamese documentation, and PHP release hardening fixes (`403` on read-only resources, `RateLimiter` store checks, `context_picker` middleware coverage, strict JSON object and safe integer handling, `DateTimePicker` instant preservation, merged field validation rules, and `BelongsToMany` pivot subqueries). No code change to the Rust crates; schema `v1.13` unchanged (`CHANGELOG.md`).

## Shipped in 0.2.12 {#shipped-in-0-2-12}

- **Compact top bar, custom sign-in hero, and working-context picker:** `Panel::compact_topbar()` moves language, theme, and `environment_label` into `AccountMenu`; `Panel::login_hero(LoginHero::new(..))` shows a full-bleed same-origin image with optional hero copy; `Panel::context_picker(ContextPicker::new(..))` wires a top-bar switcher to an app-owned `GET`/`PUT` endpoint; renderer updated to tino-ui 2.20.0. Schema `v1.13` (`CHANGELOG.md`).

## Shipped in 0.2.11 {#shipped-in-0-2-11}

- **Fix:** a long page title stays on two lines beside the header actions, or the actions move below it (tino-ui 2.19.2). Schema `v1.12` unchanged.

## Shipped in 0.2.10 {#shipped-in-0-2-10}

- **Fix:** a page header with many actions keeps a readable title; the actions move to their own row below it (tino-ui 2.19.1). Schema `v1.12` unchanged.

## Shipped in 0.2.9 {#shipped-in-0-2-9}

- **Maintenance:** tino-ui 2.19.0 in the renderer (the calendar stays in the main bundle) and vite 8.3.7 for a dev-server advisory. Schema `v1.12` unchanged.

## Shipped in 0.2.8 {#shipped-in-0-2-8}

- **Hooks for host apps:** encrypt the TOTP secret with the app's own key service, ask the signed-in user for a fresh code before a sensitive action (sharing the sign-in's single-use and guess limits), and read the request context (user, roles, client IP and port, request id) in actions and write hooks. Schema `v1.12` unchanged.

## Shipped in 0.2.7 {#shipped-in-0-2-7}

- **Menu clusters, compact filters, hero fill:** `cluster` / `cluster_section` group low-traffic resources under one menu item with a sub-navigation; lists with two or more select filters show them behind one "Bộ lọc" button; a stretched `area_hero` chart fills its card; the sidebar logo lines up with the menu icons. Schema `v1.12` (`CHANGELOG.md`).

## Shipped in 0.2.6 {#shipped-in-0-2-6}

- **Leaf scene on a branded login, themed hero chart:** `login_scene()` keeps the 3D leaf scene on the login hero when the panel has a logo; the logo stays in the header. The `area_hero` chart takes the panel frame or brand colour. Schema `v1.11` (`CHANGELOG.md`).

## Shipped in 0.2.5 {#shipped-in-0-2-5}

- **Equal-height dashboard rows:** a `main` and a `side` widget sharing a row stretch to the row height; empty and error states sit in the middle of the extra space. Renderer only, schema `v1.10` unchanged.

## Shipped in 0.2.4 {#shipped-in-0-2-4}

- **Frame colour, link actions and empty states:** a panel frame colour for the sidebar and top bar with derived AA tokens in light and dark mode and a matching login art (`chrome_color`); record actions that are plain same-origin links on rows and on view and edit page headers, optionally in a new tab (`url`, `new_tab`); relation managers shown only on the view page (`hidden_on_edit`); a link button in a table's empty state, static or computed from the parent record (`empty_action`). Schema `v1.10` (`CHANGELOG.md`).

## Shipped in 0.2.3 {#shipped-in-0-2-3}

- **Dependent choices and links:** choices computed on the server from the rest of the form (`options_using`, `depends_on`), checked again on save, in forms, repeater items and action dialogs; same-origin links and downloads on text columns and entries (`url`, `download`); a relationship multi-select in an action dialog no longer gets `404`. Schema `v1.9` (`CHANGELOG.md`).

## Shipped in 0.2.2 {#shipped-in-0-2-2}

- **Form builder pieces:** a `Repeater` field for lists of items edited on one screen (two levels, server-owned item keys and locks), rows reordered by drag and drop or the keyboard on tables and relation managers (`reorderable`, `before_reorder`, `_reorder`), fields shown by another field's value (`visible_when`, also in relation forms and action dialogs), and actions that fill the edit form with one-step undo (`fill_form`). Schema `v1.8` (`CHANGELOG.md`).

## Shipped in 0.2.1 {#shipped-in-0-2-1}

- **Gaps found while building a real panel:** text columns cut to a set length with the full text on hover and keyboard focus (`limit`), fields locked by another field's value (`disabled_when`, ignored by the server while locked), a JSON field and entry, filter defaults, a narrowing query on table widgets, and resources hidden from the menu; the server also never writes a disabled field. Schema `v1.7` (`CHANGELOG.md`).

## Shipped in 0.2.0 {#shipped-in-0-2-0}

- **PostgreSQL and MySQL with Vietnamese search:** uniform accent-insensitive Vietnamese search on SQLite, PostgreSQL (`translate`, no `unaccent` extension required), and MySQL / MariaDB (`replace()`), NFKD-normalized login rate-limit keys, and multi-database suites via `TINOLEAF_TEST_DATABASE_URL` (`CHANGELOG.md`, `README.md`, `docs/quyet-dinh.md` §2, §13).
- **Actions, view pages, array fields, and form layouts:** custom row, header, and bulk actions with confirmation and typed dialog forms, read-only view pages with infolists, `MultiSelect` (JSON lists and `belongs_to_many` join tables), `CheckboxList`, `Radio`, `TagsInput`, and 1–4 column grids with `Tabs` and `Fieldset` (`schema/v1` `1.2`–`1.4`, `CHANGELOG.md`).
- **Soft deletes, relation managers, CSV, global search, and charts:** soft deletes with trash/restore/force-delete, `ChartWidget`, `has_many` and `belongs_to_many` relation managers, CSV export and import, panel-wide global search (`⌘K`), and Vietnamese translation of all 138 default validation templates (`schema/v1` `1.3`–`1.4`, `CHANGELOG.md`).
- **Uploads, multiple panels, notifications, profile, and 2FA:** staged file and image uploads with magic-byte verification, multiple panels per user type with custom brand colours, database notification inbox, profile page with password changes, TOTP two-step sign-in (`tinoleaf:reset-2fa`), signed-in sessions, and staff area (`schema/v1` `1.5`–`1.6`, `CHANGELOG.md`).
- **Synchronized Rust and Go releases:** `v0.2.0` and `go/v0.2.0` ship the same feature set, `schema/v1` `1.6` contract, and byte-identical embedded renderer (`README.md`, `go/README.md`, `CHANGELOG.md`).

## Planned after 0.4 {#planned-after-0-4-0}

- **Later and framework work:** `simple_paginate`, accent folding beyond Vietnamese letters, per-row relationship aggregate (`withCount`, `withSum`) and computed columns, server-side widget query caching, safe integer caps in Rust and Go, known-device cookie or account-unlock command, and publishing `tinoleaf` and `tinoleaf-react` on `crates.io` (`README.md` §Roadmap, `CHANGELOG.md`, `docs/quyet-dinh.md`).
- **Under consideration, no date:** multi-tenancy (`{path}/{tenant}/...`), real-time collaboration (WebSocket / SSE), third-party plugin packaging, public REST / GraphQL API generation, built-in AI assistant. These are ideas, not commitments (`README.md` §Roadmap).

:::cards
- project | Project overview | Check current `v0.4.0` and `go/v0.4.0` compatibility.
- project/limitations | Known limitations in 0.4 | Review current `0.4.0` boundaries and workarounds.
:::
