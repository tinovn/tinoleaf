---
title: Known limitations in 0.4
navTitle: Known limitations
description: Accepted scope boundaries and technical trade-offs in Tinoleaf 0.4.4, sourced from CHANGELOG.md and docs/quyet-dinh.md.
order: 131
---

Tinoleaf `0.4.4` keeps its contracts explicit and predictable. Every constraint below is verified in the codebase, enforced at startup, or documented in `CHANGELOG.md` and `docs/quyet-dinh.md`.

## Framework and database drivers {#database-and-framework}

- **`laravel-rust` version pin:** `tinoleaf` pins `laravel-rust = ">=0.5.0, <0.6"` because pre-1.0 minor releases can introduce breaking changes (`docs/quyet-dinh.md` §1).
- **Application selects the DB driver feature:** `tinoleaf` enables only `laravel-rust/database`, so `cargo build -p tinoleaf` does not compile standalone without an application or workspace test enabling a concrete driver such as `database-sqlite`, `database-postgres`, or `database-mysql` (`docs/quyet-dinh.md` §2).
- **Database CI and search indexing:** accent-insensitive Vietnamese search works across SQLite, PostgreSQL, and MySQL / MariaDB without any boot warning, folding Vietnamese letters and combining marks only (not other diacritic scripts). GitHub Actions CI runs the suites on SQLite (`ci-rust`, `ci-go`) and again on PostgreSQL 18 and MySQL 8.4 (`ci-db`). Large tables need an expression index (`pg_trgm` GIN on PostgreSQL) or generated column (MySQL) to avoid full scans (`CHANGELOG.md`, `guides/databases-and-search`).

## Panels, resources, tables, and forms {#panels-and-resources}

- **One resource per model within a panel:** multiple panels may share one user type side by side (such as `/admin` and `/warehouse`), and separate panels may each register a resource for the same model. Inside a single panel, relationship titles and `_options` look up target resources by model type, so `Panel::check` enforces at most one resource per model per panel (`crates/tinoleaf/src/panel_check.rs`, `docs/quyet-dinh.md` §9).
- **Table, form, and upload bounds:** per-row relationship aggregate (`withCount`, `withSum`) and computed columns are not included (table footer summaries `sum`/`avg`/`min`/`max` are supported on `MoneyColumn` and `NumberColumn`); `per_page` accepts `10`, `25`, `50`, or `100`; forms accept `1` to `4` columns (plus `Tabs` and `Fieldset`) and infolists accept `1` to `3` columns; `FileUpload` is supported only on a resource's own form (not relation managers or action dialogs), and `MultiSelect::belongs_to_many` works only on resource forms; integer inputs do not cap values above `2^53 - 1`, and updates lock the row (`SELECT ... FOR UPDATE`) only on resources with `CONFLICT_CHECK` on and `TRANSACTIONAL` left on (`CHANGELOG.md`, `docs/quyet-dinh.md` §7, §12, §13).
- **Dashboard widget queries:** `StatsWidget`, `TableWidget`, and `ChartWidget` closures execute on each dashboard load without built-in caching (`docs/quyet-dinh.md` §10).

## Authentication, profile, and code generators {#auth-and-generators}

- **Rate-limit counters:** successful sign-ins clear the two NFKD-normalized account counters (`5 / 15 min` per email+IP and `50 / 60 min` per email), while the per-IP counter (`20 / 15 min`) is not refunded because `laravel-rust` `0.5` has no `Bucket::give_back`. An attacker with ~3 IPs who knows an admin email can still reach the `50 / hour` account ceiling (`CHANGELOG.md`, `docs/quyet-dinh.md` §8, §13, §15).
- **Profile, 2FA, and sessions:** built-in TOTP two-step sign-in and the profile page require a user model whose primary key is its auth id; signed-in sessions require `SESSION_DRIVER=database` and revoke all other sessions together (no per-session revoke). `tinoleaf:install` still emits `login_guard` checks rejecting `users.two_factor_secret` or `users.two_factor_confirmed_at` if those framework columns exist on `User` (Tinoleaf's built-in 2FA stores its state in `tinoleaf_two_factor`) (`CHANGELOG.md`, `docs/quyet-dinh.md` §11).
- **Cache store inspection & password rehashing:** boot cache checks inspect only the top-level store (not inner `Failover` or `Custom` stores); `Auth::validate` rehashes outdated password hashes on match (`docs/quyet-dinh.md` §8, §13).
- **Model parser scope:** `make:tinoleaf-resource --generate` parses `src/models/<model>.rs` directly (no live DB schema fallback), skips enums, `usize`, `Json`, and `owner_key` `exists` rules for manual review, uses basic English pluralization, and writes `make:tinoleaf-user` only when `User` matches starter fields (`docs/quyet-dinh.md` §11).

:::cards
- guides/databases-and-search | Databases and search | Configure SQLite, PostgreSQL, and MySQL and index Vietnamese search.
- panels/multiple-panels | Multiple panels | Run several panels side by side on the same user type.
- access/profile-and-two-factor | Profile and two-step sign-in | Enable password changes, TOTP 2FA, and signed-in sessions.
- project/roadmap | Roadmap | See shipped `0.4.4` features and planned items for `0.5+`.
:::
