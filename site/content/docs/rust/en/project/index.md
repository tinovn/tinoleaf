---
title: Project
navTitle: Overview
sectionTitle: Project
description: Repository layout, release status, MIT license, and engineering principles of Tinoleaf 0.1.0.
order: 130
---

Tinoleaf is developed in the open at `https://github.com/tinovn/tinoleaf` under the MIT License (`LICENSE`). Both the Laravel for Rust edition (`v0.1.0`) and the Laravel Go edition (`go/v0.1.0`) live in the same repository and share a single JSON Schema contract (`schema/v1`) and embedded React renderer (`renderer/`).

## Release status and compatibility {#status}

| Target | Version / tag | Framework & toolchain | Primary database |
| --- | --- | --- | --- |
| Laravel for Rust | `v0.1.0` (git dependency; not yet on `crates.io`) | `laravel-rust >= 0.3.0, < 0.4`, Rust `>= 1.99` (`1.99.1`) | SQLite (accent-insensitive Vietnamese search) |
| Laravel Go | `go/v0.1.0` (`github.com/tinovn/tinoleaf/go`) | `go.laravel.com v0.3.0`, Go `1.27` (`1.27.1`) | SQLite (`go/sqlitefold` Vietnamese search) |
| Schema & renderer | `schema/v1` (`SchemaVersion = 1`) | React 19, Tailwind CSS v4, Tino Design System v2 | Language-neutral HTTP & JSON |

## Repository layout {#repository-layout}

| Path | Role |
| --- | --- |
| `crates/tinoleaf` | Core Rust crate: schema v1 types, typed builders, `Resource` trait, service provider, HTTP handlers, SQLite search, and CLI generators |
| `crates/tinoleaf-react` | Rust crate embedding the prebuilt React bundle (`dist/`) via `laravel::embed!("dist")` |
| `go` | Laravel Go module (`github.com/tinovn/tinoleaf/go`), `go/schema`, `go/fold`, `go/sqlitefold`, CLI generators, and embedded `go/dist` |
| `schema/v1` | `tinoleaf.schema.json`, round-trip fixtures, generated TypeScript definitions (`types.gen.ts`), and `http-contract.md` |
| `renderer` | React 19 + Tailwind CSS v4 single-page renderer built on Tino Design System v2 |
| `examples/shop`, `go/examples/shop` | Bakery sample applications in Rust and Go with four resources, policies, dashboard widgets, seed data, and end-to-end tests |
| `site` | Static Next.js documentation website (`@tinoleaf/site`) |
| `docs` | Engineering decisions and scope records (`docs/quyet-dinh.md`) |

## Reporting security issues {#security-reporting}

Report security vulnerabilities privately to the maintainers rather than opening a public GitHub issue (`README.md` §Security).

:::cards
- project/limitations | Known limitations in 0.1 | Accepted trade-offs and constraints documented in `CHANGELOG.md` and `docs/quyet-dinh.md`.
- project/roadmap | Roadmap | Planned items outside `0.1.0` with exact repository sources.
:::
