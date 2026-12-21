---
title: Known limitations in 0.2
navTitle: Known limitations
description: Accepted scope boundaries and engineering trade-offs in Tinoleaf PHP 0.2.12, sourced from CHANGELOG.md and docs/quyet-dinh.md.
order: 131
---

Tinoleaf PHP (`0.2.12`) shares `schema/v1` (`1.13`) and feature scope with the Rust and Go editions. The boundaries below are enforced by `Panel::check()`, `php artisan tinoleaf:check`, or documented in `CHANGELOG.md`.

## Framework and database {#db-and-framework}

- **PHP `^8.4` and Laravel `^13.0`:** relies on typed class constants, `readonly` classes, enums, and native Laravel 13 subsystems (Eloquent, `Gate`/Policy, `Validator`, `RateLimiter`, `Storage`).
- **Vietnamese accent-insensitive search & indexing:** runs uniformly on SQLite (`SqliteFold` or nested `replace()`), PostgreSQL (`translate`), and MySQL / MariaDB (`replace`), folding Vietnamese letters and combining marks only. Large tables need expression indexes (`pg_trgm` GIN on PostgreSQL) or generated columns (MySQL).

## Panels, resources, tables, and forms {#panels-resources}

- **One resource per model within a panel:** sibling panels (`/admin` and `/warehouse`) may each register a resource for the same Eloquent model with distinct `$policy` classes, but within **one panel** each model binds to at most one resource.
- **Table, form, and upload bounds:** `belongs_to` relationship columns cannot enable `sortable()` or `searchable()`; aggregate and computed columns are not included yet; `perPage()` accepts only `10`, `25`, `50`, or `100`; forms allow `1..4` columns (`Tab`, `Fieldset`) and infolists `1..3` columns; `FileUpload` is limited to top-level resource forms (not `has_many` forms or action dialogs); `MultiSelect::belongsToMany` is limited to resource forms; integer inputs do not yet cap at `2^53 - 1`; updates do not issue `SELECT ... FOR UPDATE`.
- **Dashboard widget queries:** `StatsWidget`, `TableWidget`, and `ChartWidget` loaders run on every dashboard load without built-in query caching.

## Auth, profile, and multi-worker caching {#auth-and-cache}

- **Sign-in ceiling:** an attacker who knows an admin email and rotates across ~3 IPs can still hit the `50 / hour` (`429`) NFKD-normalized account ceiling.
- **Profile, 2FA, and sessions:** session listing requires `SESSION_DRIVER=database` and revokes all other sessions together (per-session revocation is not yet included).
- **Multi-worker PHP-FPM caching:** `CACHE_STORE=null` fails at boot; multi-worker deployments require `redis` or `database` (and `redis` is required when calling `Tinoleaf::verifyTotp()` inside a database transaction so rate-limit increments do not roll back).

:::cards
- guides/databases-and-search | Databases and search | Configure SQLite, PostgreSQL, MySQL, and Vietnamese search indexes.
- panels/multiple-panels | Multiple panels | Mount multiple `PanelProvider` classes side by side.
- access/profile-and-two-factor | Profile and two-factor auth | Enable password change, TOTP 2FA, and session management.
- project/roadmap | Roadmap | Review `0.2.12` scope and upcoming work.
:::
