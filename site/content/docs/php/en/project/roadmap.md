---
title: Roadmap
navTitle: Roadmap
description: Full feature scope of Tinoleaf PHP 0.2.12 (schema 1.13) and planned follow-up work.
order: 132
---

This page summarizes the capabilities delivered in Tinoleaf PHP `0.2.12` (`schema/v1` `1.13`, aligned with Rust `v0.2.12` and Go `go/v0.2.12`) alongside planned next steps.

## Included in PHP 0.2.12 {#scope-0-2-12}

- **Core, Panels & `schema/v1` `1.13` UI:** `PanelProvider`, `Panel`, `Resource`, multiple panels, `brandColor` & `chromeColor`, `logo`, `loginScene`, `loginHero`, `compactTopbar`, `contextPicker`, `navigationGroup`, `cluster` / `clusterSection`, `staffArea`, `environmentLabel`, and `userRoles`.
- **Tables, Forms, Infolists, Actions, Relations & Widgets:** 7 column builders, 2 filters, drag `reorderable`, 15 form components including 2-level `Repeater`, `optionsUsing` / `dependsOn`, `visibleWhen` / `disabledWhen`, `Tab` / `Section` / `Fieldset`, 8 infolist entries, row/header/bulk/link actions + `fillForm`, CSV export/import, `HasManyRelation` & `BelongsToManyRelation` (`hiddenOnEdit`, `allowOnView`, `emptyAction`), `StatsWidget`, `TableWidget`, and `ChartWidget`.
- **Security & operations:** deny-by-default Laravel Policies, pervasive `Resource::query($user)`, `SoftDeletes` trash lifecycle, 3-database Vietnamese accent-insensitive search (`Tinoleaf\Search\Fold` + `SqliteFold`), magic-byte verified `FileUpload`, `PanelNotification` database inbox, profile + TOTP 2FA + `TotpSecretCipher` + `Tinoleaf::verifyTotp()` + `RequestContext::current()`, and 6 Artisan commands (`tinoleaf:install`, `make:tinoleaf-resource`, `make:tinoleaf-user`, `tinoleaf:check`, `tinoleaf:reset-2fa`, `tinoleaf:prune-uploads`).

## Planned after 0.2 {#planned}

- **Databases and search:** sorting and searching across `belongs_to` columns, `simplePaginate`, and accent folding beyond Vietnamese letters.
- **Tables, widgets, and pages:** relationship aggregate columns (`withCount`, `withSum`), computed columns, server-side widget query caching, and dedicated settings pages.
- **Concurrency and sign-in hardening:** row locking (`SELECT ... FOR UPDATE`) on updates, `2^53 - 1` bounds on integer inputs, and known-device cookies or unlock commands for the `50 / hour` account rate limit.
- **Cross-edition parity:** keeping `schema/v1` and the shared React renderer aligned across PHP (`tinovn/tinoleaf`), Go, and Rust.
- **Under consideration, no date:** multi-tenancy (`{path}/{tenant}/...`), real-time collaboration (WebSocket / SSE), external plugin packaging, public REST / GraphQL generation, built-in AI assistant. Ideas only, not commitments.

:::cards
- project | Project overview | Review the current compatibility matrix across PHP, Go, and Rust.
- project/limitations | Known limitations in 0.2 | Current accepted boundaries in `0.2.12`.
:::
