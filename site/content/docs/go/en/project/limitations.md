---
title: Known limitations in 0.4
navTitle: Known limitations
description: Accepted scope boundaries and technical trade-offs in Tinoleaf go/v0.4.2, sourced from CHANGELOG.md, go/README.md, and docs/quyet-dinh.md.
order: 131
---

Tinoleaf `go/v0.4.2` has the same features as PHP `0.4.2`. App components, tabs, home pages per user, count colors, sign-in through another service, a tab's own order, a table's own search and its text, the sign-in page options, the hook after a CSV export, writes without a transaction, and the additions of `0.4.2` that `docs/parity.md` lists have no Go builders yet; they are in the Rust version. Every constraint below is verified in the codebase, enforced at startup, or documented in `CHANGELOG.md`, `go/README.md`, and `docs/quyet-dinh.md`.

## Framework and database drivers {#database-and-framework}

- **Go 1.27 & `go.laravel.com v0.3.0`:** the module relies on Go 1.27 (`encoding/json/v2` and generic methods on `.Relationship(..)`) and targets `go.laravel.com v0.3.0` (`go/README.md`, `docs/quyet-dinh.md` §14).
- **Database CI and search indexing:** accent-insensitive Vietnamese search works across SQLite (`go/sqlitefold` or nested `replace()` fallback), PostgreSQL (`translate`), and MySQL / MariaDB without any boot warning, folding Vietnamese letters and combining marks only (not other diacritic scripts). GitHub Actions CI runs the suites on SQLite (`ci-rust`, `ci-go`) and again on PostgreSQL 18 and MySQL 8.4 (`ci-db`). Large tables need an expression index (`pg_trgm` GIN on PostgreSQL) or generated column (MySQL) (`go/README.md`, `guides/databases-and-search`).

## Panels, resources, tables, and forms {#panels-and-resources}

- **One resource per model within a panel:** multiple panels may share one user type side by side (such as `/admin` and `/warehouse`), and separate panels may each register a resource for the same model. Inside a single panel, relationship titles and `_options` look up target resources by model type, so boot validation rejects duplicate model types in the same panel (`go/panel_check.go`, `docs/quyet-dinh.md` §9, §14).
- **Table, form, and upload bounds:** per-row relationship aggregate (`withCount`, `withSum`) and computed columns are not included (table footer summaries `Sum`/`Avg`/`Min`/`Max` are supported on `MoneyColumn` and `NumberColumn`); `PerPage` accepts `10`, `25`, `50`, or `100`; forms accept `1` to `4` columns (plus `Tabs` and `Fieldset`) and infolists accept `1` to `3` columns; `NewFileUpload` is supported only on a resource's own form (not relation managers or action dialogs), and `NewMultiSelectRelation` works only on resource forms; integer inputs do not cap values above `2^53 - 1`, and updates lock the row (`SELECT ... FOR UPDATE`) only on resources with `ConflictCheck` on (`CHANGELOG.md`, `docs/quyet-dinh.md` §7, §12, §13).
- **Dashboard widget queries:** `StatsWidget`, `TableWidget`, and `ChartWidget` callbacks execute on each dashboard load without built-in caching (`docs/quyet-dinh.md` §10).

## Authentication, profile, and code generators {#auth-and-generators}

- **Rate-limit ceiling:** an attacker with ~3 IP addresses who knows an administrator's email can still reach the `50 / hour` NFKD-normalized account ceiling (`429`) (`CHANGELOG.md`, `docs/quyet-dinh.md` §15).
- **Profile, 2FA, and sessions:** built-in TOTP two-step sign-in and the profile page require a user model whose primary key is its auth id; signed-in sessions require `SESSION_DRIVER=database` and revoke all other sessions together (no per-session revoke). `tinoleaf:install` still emits `LoginGuard` checks rejecting `TwoFactorSecret` or `TwoFactorConfirmedAt` if those columns exist on `models.User` (Tinoleaf's built-in 2FA stores its state in `tinoleaf_two_factor`) (`CHANGELOG.md`, `docs/quyet-dinh.md` §15).
- **Multi-process cache stores:** rate-limit counters live in `config.Cache.Store`; `discard` stops boot, `memory` logs a warning, and multi-process deployments require a shared store (`database` or `redis`) (`docs/quyet-dinh.md` §14).
- **Model parser scope:** `make:tinoleaf-resource --generate` parses struct files in `models/` via `go/ast` (no live DB schema fallback), skips `json:"-"` and unsupported composite types for manual review, and `tinoleaf:install` scaffolds `make:tinoleaf-user` only when `models.User` matches starter fields (`docs/quyet-dinh.md` §15).

:::cards
- guides/databases-and-search | Databases and search | Configure SQLite, PostgreSQL, and MySQL and index Vietnamese search.
- panels/multiple-panels | Multiple panels | Run several panels side by side on the same user type.
- access/profile-and-two-factor | Profile and two-step sign-in | Enable password changes, TOTP 2FA, and signed-in sessions.
- project/roadmap | Roadmap | See shipped `go/v0.4.2` features and planned items for `0.5+`.
:::
