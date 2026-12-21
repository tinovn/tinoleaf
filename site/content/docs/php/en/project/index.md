---
title: Project
navTitle: Overview
sectionTitle: Project
description: Open-source repository layout, release status, MIT license, and engineering principles for Tinoleaf Laravel PHP (0.2.12).
order: 130
---

Tinoleaf is developed in the open at `https://github.com/tinovn/tinoleaf` under the MIT license (`LICENSE`). All three editions — Laravel PHP (`tinovn/tinoleaf`), Laravel Go (`github.com/tinovn/tinoleaf/go`), and Laravel for Rust (`crates/tinoleaf`) — live in one repository, share `schema/v1` (`1.13`), and bundle the exact same prebuilt React renderer (`php/dist`, `go/dist`, `crates/tinoleaf-react/dist`).

## Release status and compatibility {#status}

| Edition | Version / package | Framework & runtime | Supported databases |
| --- | --- | --- | --- |
| Laravel PHP | `0.2.12` (`tinovn/tinoleaf`) | Laravel `^13.0`, PHP `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | SQLite (`SqliteFold`), PostgreSQL 16/18, MySQL 8.4 |
| Laravel Go | `go/v0.2.12` (`github.com/tinovn/tinoleaf/go`) | `go.laravel.com v0.3.0`, Go `1.27` | SQLite, PostgreSQL 18, MySQL 8.4 |
| Laravel for Rust | `v0.2.12` (git install) | `laravel-rust >= 0.3.0, < 0.4`, Rust `>= 1.99` | SQLite, PostgreSQL 18, MySQL 8.4 |
| Schema & renderer | `schema/v1` (`SCHEMA_VERSION = 1`, `1.13`) | React 19, Tailwind CSS v4, Tino Design System v2 | Language-neutral HTTP & JSON contract |

## Repository layout {#repo-layout}

| Path | Role |
| --- | --- |
| `php/src` | Laravel PHP package (`Tinoleaf\`): `Schema`, `Tables`, `Forms`, `Infolists`, `Actions`, `Relations`, `Widgets`, `Notifications`, `Search`, `Http`, `Console`, and `TinoleafServiceProvider` |
| `php/dist` | Prebuilt React renderer served at `/vendor/tinoleaf/{file}` |
| `php/examples/shop` | Two-panel bakery sample app (`/admin` and `/warehouse`) on Laravel 13 |
| `php/tests` | PHPUnit 13 test suite with `opis/json-schema` contract verification |
| `schema/v1` | `tinoleaf.schema.json`, JSON fixtures, generated TypeScript types, and `http-contract.md` |
| `renderer` | React 19 + Tailwind CSS v4 UI built on Tino Design System v2 |
| `site` | Static Next.js documentation site (`@tinoleaf/site`) |

## Reporting security issues {#security}

Please report vulnerabilities privately to the maintainers rather than opening a public GitHub issue (`README.md`, Security section).

:::cards
- project/limitations | Known limitations in 0.2 | Accepted scope trade-offs documented in `CHANGELOG.md` and `docs/quyet-dinh.md`.
- project/roadmap | Roadmap | Features in `0.2.12` and planned follow-up work.
:::
