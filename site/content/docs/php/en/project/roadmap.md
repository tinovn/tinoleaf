---
title: Roadmap
navTitle: Roadmap
description: Full feature scope of Tinoleaf PHP 0.2.13 (schema 1.13) and planned follow-up work.
order: 132
---

This page summarizes what shipped in Tinoleaf PHP `0.2.13` (`v0.2.13`, `schema/v1` `1.13`, aligned with Rust `v0.2.13` and Go `go/v0.2.13`) alongside planned next steps.

## Shipped in 0.2.13 {#shipped-in-0-2-13}

- **Laravel PHP edition (`tinovn/tinoleaf`):** `PanelProvider`, `Panel`, `Resource`, multiple panels, `brandColor` & `chromeColor`, `logo`, `loginScene`, `loginHero`, `compactTopbar`, `contextPicker`, `navigationGroup`, `cluster` / `clusterSection`, `staffArea`, `environmentLabel`, `userRoles`, 7 column builders, 2 filters, drag `reorderable`, 15 form components including 2-level `Repeater`, `optionsUsing` / `dependsOn`, `visibleWhen` / `disabledWhen`, `Tab` / `Section` / `Fieldset`, 8 infolist entries, row/header/bulk/link actions + `fillForm`, CSV export/import, `HasManyRelation` & `BelongsToManyRelation` (`hiddenOnEdit`, `allowOnView`, `emptyAction`), `StatsWidget`, `TableWidget`, `ChartWidget`, deny-by-default Laravel Policies, pervasive `Resource::query($user)`, `SoftDeletes` trash lifecycle, 3-database Vietnamese search (`SqliteFold`, `translate`, `replace`), magic-byte verified `FileUpload`, `PanelNotification`, profile + TOTP 2FA + `TotpSecretCipher` + `Tinoleaf::verifyTotp()` + `RequestContext::current()`, 6 Artisan commands, prebuilt `php/dist` served at `/vendor/tinoleaf/`, `php/examples/shop`, and CI on SQLite / PostgreSQL 18 / MySQL 8.4 (`CHANGELOG.md`).
- **PHP hardening fixes:** `403` on create/update for resources without a form; `RateLimiter` store resolution (`null` fails boot, `array` warns, TOTP step-up refuses database cache inside a transaction); `context_picker` middleware coverage; permission checked before reading body on custom actions; strict JSON object validation and `±(2^53−1)` safe integer bounds; `DateTimePicker` instant preservation across offsets and `app.timezone`; field builder rules merged with `Resource::rules()`; `BelongsToMany` pivot subqueries; exact `Cache-Control: no-store` (`CHANGELOG.md`).

## Shipped in 0.2.12 (Rust & Go, included in PHP 0.2.13) {#shipped-in-0-2-12}

- **Compact top bar, custom sign-in hero, and working-context picker:** `compactTopbar()`, `loginHero()`, and `contextPicker()` with matching boot checks, plus renderer tino-ui 2.20.0. Schema `v1.13` (`CHANGELOG.md`).

## Planned after 0.2 {#planned}

- **`0.3` "stronger tables":** custom pages, dashboard period selector, sorting and searching on relationship columns, date-range filters, table customization, inline cell editing, quick shortcuts and saved views, summary rows, and password reset.
- **Later and cross-edition parity:** `simplePaginate`, accent folding beyond Vietnamese letters, relationship aggregate (`withCount`, `withSum`) and computed columns, server-side widget query caching, `SELECT ... FOR UPDATE` row locking on updates, known-device cookies or unlock commands for the `50 / hour` account rate limit, and keeping `schema/v1` and the shared React renderer aligned across PHP (`tinovn/tinoleaf`), Go, and Rust (`README.md` §Roadmap, `CHANGELOG.md`).
- **Under consideration, no date:** multi-tenancy (`{path}/{tenant}/...`), real-time collaboration (WebSocket / SSE), external plugin packaging, public REST / GraphQL generation, built-in AI assistant. Ideas only, not commitments (`README.md` §Roadmap).

:::cards
- project | Project overview | Review the current compatibility matrix across PHP, Go, and Rust.
- project/limitations | Known limitations in 0.2 | Current accepted boundaries in `0.2.13`.
:::
