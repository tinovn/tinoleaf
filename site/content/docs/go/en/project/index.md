---
title: Project
navTitle: Overview
sectionTitle: Project
description: Repository layout, release status, MIT license, and engineering principles of Tinoleaf for Laravel Go (go/v0.2.13).
order: 130
---

Tinoleaf is developed in the open at `https://github.com/tinovn/tinoleaf` under the MIT License (`LICENSE`). All three editions — Laravel Go (`go/v0.2.13`, module `github.com/tinovn/tinoleaf/go`), Laravel for Rust (`v0.2.13`), and Laravel PHP (`tinovn/tinoleaf`, `v0.2.13`) — live in the same repository, sharing `schema/v1` (`1.13`) and an identical embedded React renderer bundle (`go/dist`, verified byte-for-byte against `crates/tinoleaf-react/dist` and `php/dist`).

## Release status and compatibility {#status}

| Target | Version / tag | Framework & toolchain | Supported databases |
| --- | --- | --- | --- |
| Laravel Go | `go/v0.2.13` (`github.com/tinovn/tinoleaf/go`) | `go.laravel.com v0.3.0`, Go `1.27` (`1.27.1`) | SQLite (`go/sqlitefold`, CI), PostgreSQL 18, MySQL 8.4 |
| Laravel for Rust | `v0.2.13` (git dependency; not yet on `crates.io`) | `laravel-rust >= 0.3.0, < 0.4`, Rust `>= 1.99` (`1.99.1`) | SQLite (CI), PostgreSQL 18, MySQL 8.4 (Vietnamese search on all three) |
| Laravel PHP | `v0.2.13` (`tinovn/tinoleaf`) | Laravel `^13.0`, PHP `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | SQLite (`SqliteFold`, CI), PostgreSQL 18, MySQL 8.4 |
| Schema & renderer | `schema/v1` (`SchemaVersion = 1`, `1.13`) | React 19, Tailwind CSS v4, Tino Design System v2 | Language-neutral HTTP & JSON |

## Repository layout {#repository-layout}

| Path | Role |
| --- | --- |
| `go` | Laravel Go module (`github.com/tinovn/tinoleaf/go`): builders, HTTP handlers, multi-dialect Vietnamese search, `go/schema`, `go/fold`, `go/sqlitefold`, uploads, notifications, profile/2FA, CLI generators, and `go/dist` |
| `go/examples/shop` | Two-panel bakery sample application (`/admin` and `/warehouse`) on Laravel Go (`go.laravel.com v0.3.0`) with resources, policies, custom actions, infolists, relation managers, CSV, uploads, notifications, profile/2FA, dashboard widgets, seed data, and tests |
| `crates/tinoleaf`, `crates/tinoleaf-react` | Laravel for Rust core crate and embedded renderer crate |
| `php`, `php/examples/shop` | Laravel PHP package (`tinovn/tinoleaf`), prebuilt `php/dist`, and two-panel Laravel 13 Shop sample app |
| `schema/v1` | `tinoleaf.schema.json`, round-trip fixtures, generated TypeScript definitions (`types.gen.ts`), and `http-contract.md` |
| `renderer` | React 19 + Tailwind CSS v4 single-page renderer built on Tino Design System v2 |
| `site` | Static Next.js documentation website (`@tinoleaf/site`) |
| `docs` | Engineering decisions and scope records (`docs/quyet-dinh.md`) |

## Reporting security issues {#security-reporting}

Report security vulnerabilities privately to the maintainers rather than opening a public GitHub issue (`README.md` §Security).

:::cards
- project/limitations | Known limitations in 0.2 | Accepted trade-offs and constraints documented in `CHANGELOG.md` and `docs/quyet-dinh.md`.
- project/roadmap | Roadmap | Shipped `go/v0.2.13` milestones and planned items for `0.3+` with exact repository sources.
:::
