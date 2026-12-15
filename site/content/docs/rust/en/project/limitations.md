---
title: Known limitations in 0.1
navTitle: Known limitations
description: Accepted scope boundaries and technical trade-offs in Tinoleaf 0.1.0, sourced from CHANGELOG.md and docs/quyet-dinh.md.
order: 131
---

Tinoleaf `0.1.0` keeps its surface small and predictable. Every constraint below is tested or enforced at startup and documented in `CHANGELOG.md` and `docs/quyet-dinh.md`.

## Framework and database drivers {#database-and-framework}

- **`laravel-rust` version pin:** `tinoleaf` pins `laravel-rust = ">=0.3.0, <0.4"` because pre-1.0 minor releases can introduce breaking changes (`docs/quyet-dinh.md` §1).
- **Application selects the DB driver feature:** `tinoleaf` enables only `laravel-rust/database`, so `cargo build -p tinoleaf` does not compile standalone without an application or workspace test enabling a concrete driver such as `database-sqlite` (`docs/quyet-dinh.md` §2).
- **Databases outside SQLite:** accent-insensitive Vietnamese search runs on SQLite (full table scan via nested `replace()` around `lower()`, folding Vietnamese letters only). PostgreSQL is not yet in the CI matrix and keeps Vietnamese diacritics during search (logging a boot warning); MySQL is not supported in `0.1.0` (`CHANGELOG.md`, `docs/quyet-dinh.md` §2, §9, §13).

## Panels, resources, tables, and forms {#panels-and-resources}

- **One panel per user type & one resource per model:** panels are resolved in the container by user type, and relationship lookups resolve target resources by model type, so `Panel::check` enforces at most one panel per user model and one resource per model (`docs/quyet-dinh.md` §8, §9).
- **Table & form bounds:** `belongs_to` relationship columns cannot be `.sortable()` or `.searchable()`; aggregate and computed columns are not included; `per_page` accepts `10`, `25`, `50`, or `100`; form sections allow `1` or `2` columns; integer inputs do not cap values above `2^53 - 1` (`docs/quyet-dinh.md` §7, §12, §13).
- **Dashboard widget queries:** widget closures execute on each dashboard load without built-in caching (`docs/quyet-dinh.md` §10).

## Authentication and code generators {#auth-and-generators}

- **Rate-limit counters and two-factor sign-in:** successful sign-ins clear the two account counters (`5 / 15 min` per email+IP and `50 / 60 min` per email), while the per-IP counter (`20 / 15 min`) is not refunded because `laravel-rust 0.3.0` lacks `Bucket::give_back`. An attacker with ~3 IPs who knows an admin email can trigger the `50 / hour` account ceiling. Generated `login_guard` functions reject accounts with `two_factor_secret` or `two_factor_confirmed_at` because `0.1.0` has no 2FA prompt (`CHANGELOG.md`, `docs/quyet-dinh.md` §8, §11, §15).
- **Cache store inspection & password rehashing:** boot cache checks inspect only the top-level store (not inner `Failover` or `Custom` stores); `Auth::validate` rehashes outdated password hashes on match (`docs/quyet-dinh.md` §8, §13).
- **Model parser scope:** `make:tinoleaf-resource --generate` parses `src/models/<model>.rs` directly (no live DB schema fallback), skips enums, `usize`, `Json`, and `owner_key` `exists` rules for manual review, uses basic English pluralization, and writes `make:tinoleaf-user` only when `User` matches starter fields (`docs/quyet-dinh.md` §11).

:::cards
- project/roadmap | Roadmap | See which limitations are scheduled for `0.2.0` and later releases.
- panels/boot-checks | Boot validation | Review what `Panel::check` verifies when your application starts.
:::
