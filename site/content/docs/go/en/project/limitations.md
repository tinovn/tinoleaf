---
title: Known limitations in 0.1
navTitle: Known limitations
description: Accepted scope boundaries and technical trade-offs in Tinoleaf go/v0.1.0, sourced from CHANGELOG.md, go/README.md, and docs/quyet-dinh.md.
order: 131
---

Tinoleaf `go/v0.1.0` matches the exact scope of Rust `0.1.0`. Every constraint below is tested or enforced at startup and documented in `CHANGELOG.md`, `go/README.md`, and `docs/quyet-dinh.md`.

## Framework and database drivers {#database-and-framework}

- **Go 1.27 & `go.laravel.com v0.3.0`:** the module relies on Go 1.27 (`encoding/json/v2` and generic methods on `.Relationship(..)`) and targets `go.laravel.com v0.3.0` (`go/README.md`, `docs/quyet-dinh.md` §14).
- **Databases outside SQLite:** accent-insensitive Vietnamese search runs on SQLite via `go/sqlitefold` (`tinoleaf_fold` SQL function, or nested `replace()` fallback when `sqlitefold` is not imported), folding Vietnamese letters only. PostgreSQL and MySQL are not yet in the CI matrix; search there uses a plain `LIKE` and logs a warning at boot (`go/README.md`, `CHANGELOG.md`, `docs/quyet-dinh.md` §14).

## Panels, resources, tables, and forms {#panels-and-resources}

- **One resource per model:** relationship titles and `_options` look up target resources by model type, so boot validation rejects duplicate model types in the same panel (`docs/quyet-dinh.md` §9, §14).
- **Table & form bounds:** `belongs_to` relationship columns cannot be `.Sortable()` or `.Searchable()`; aggregate and computed columns are not included; `PerPage` accepts `10`, `25`, `50`, or `100`; form sections allow `1` or `2` columns; integer inputs do not cap values above `2^53 - 1` (`docs/quyet-dinh.md` §7, §12, §13).
- **Dashboard widget queries:** widget fetch callbacks execute on each dashboard load without built-in caching (`docs/quyet-dinh.md` §10).

## Authentication and code generators {#auth-and-generators}

- **Rate-limit ceiling and two-factor sign-in:** an attacker with ~3 IP addresses who knows an administrator's email can reach the `50 / hour` account ceiling (`429`). Generated `LoginGuard` functions reject accounts with two-factor fields set because `go/v0.1.0` has no 2FA prompt (`CHANGELOG.md`, `docs/quyet-dinh.md` §15).
- **Multi-process cache stores:** rate-limit counters live in `config.Cache.Store`; `discard` stops boot, `memory` logs a warning, and multi-process deployments require a shared store (`database` or `redis`) (`docs/quyet-dinh.md` §14).
- **Model parser scope:** `make:tinoleaf-resource --generate` parses struct files in `models/` via `go/ast` (no live DB schema fallback), skips `json:"-"` and unsupported composite types for manual review, and `tinoleaf:install` scaffolds `make:tinoleaf-user` only when `models.User` matches starter fields (`docs/quyet-dinh.md` §15).

:::cards
- project/roadmap | Roadmap | See which limitations are scheduled for `0.2.0` and later releases.
- panels/boot-checks | Boot validation | Review what `Package.Register` verifies when `laravel.New` boots.
:::
