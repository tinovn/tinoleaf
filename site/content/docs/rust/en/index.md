---
title: Introduction
navTitle: Introduction
description: Typed admin panels for Laravel for Rust, powered by language-neutral JSON schema v1 and an embedded React interface built with Tino Design System v2.
order: 1
---

Tinoleaf adds an admin panel to a [Laravel for Rust](https://laravel.com/rust) application. You declare resources, data tables, forms, policies, and dashboard widgets in typed Rust. The server enforces authorization and row scoping before returning JSON conforming to `schema/v1`, and the `tinoleaf-react` crate serves the prebuilt React interface directly from your application binary.

:::demo

## Why Tinoleaf {#why-tinoleaf}

- **Vietnamese first, English included:** panels default to `Locale::Vi` and the `Asia/Ho_Chi_Minh` time zone, with built-in `Locale::En` and per-browser language switching.
- **Integer VND money:** `MoneyColumn` and `MoneyInput` default to `VND` and exchange integer amounts in the smallest currency unit (`390.000 đ` in Vietnamese, `₫390,000` in English).
- **Accent-insensitive Vietnamese search:** search on SQLite, PostgreSQL, and MySQL / MariaDB folds Vietnamese diacritics, `đ`/`Đ`, Unicode composition (NFC/NFD), and letter case while escaping SQL `LIKE` wildcards.
- **Typed builders checked at compile time and boot:** columns and fields accept typed model columns such as `TextColumn::make(Product::name)` so typos fail `cargo build`, and `Panel::check` validates slugs, relationships, and widgets at startup.
- **Deny-by-default code generators:** `tinoleaf:install` and `make:tinoleaf-resource` never overwrite existing files, exclude sensitive model fields, and generate policies where all five permissions return `false` until edited.
- **Single-binary deployment:** `tinoleaf-react` embeds the compiled bundle via `laravel::embed!("dist")`, requiring no Node.js runtime in production.

## Support matrix in 0.2.0 {#support-matrix}

| Requirement | Supported in 0.2.0 | Verification |
| --- | --- | --- |
| `laravel-rust` | `>= 0.3.0, < 0.4` | Tested on `0.3.0` |
| Rust | `>= 1.99` (edition 2024) | Pinned and tested on `1.99.1` |
| SQLite | Supported with accent-insensitive Vietnamese search | Tested on every CI run (`crates/tinoleaf` and `examples/shop`) |
| PostgreSQL | Supported with accent-insensitive Vietnamese search (`translate`) | Tested on PostgreSQL 18 via `TINOLEAF_TEST_DATABASE_URL` (`crates/tinoleaf` and `examples/shop`) |
| MySQL | Supported (MySQL / MariaDB) with accent-insensitive Vietnamese search | Tested on MySQL 8.4 via `TINOLEAF_TEST_DATABASE_URL` (`crates/tinoleaf` and `examples/shop`) |
| Panel languages | Vietnamese (`Locale::Vi`), English (`Locale::En`) | Both tested end-to-end |
| Browsers | Evergreen browsers with ES2022 modules | Tested in Chromium Playwright suite |

## How a panel fits together {#how-it-fits-together}

1. Add `tinoleaf` and `tinoleaf-react` from the public GitHub repository `https://github.com/tinovn/tinoleaf` at tag `v0.2.0`.
2. Register `TinoleafServiceProvider::<React>` in `src/app.rs` and scaffold your panel with `cargo run -- tinoleaf:install`.
3. Generate resources from your models with `cargo run -- make:tinoleaf-resource Product --generate` and open permissions in `src/policies/`.
4. Create an administrator account with `cargo run -- make:tinoleaf-user` and sign in at `/admin`.

:::cards
- getting-started/installation | Installation | Add the Rust crates, register the service provider, and scaffold `/admin`.
- getting-started/quickstart | Quickstart | Build, authorize, and test a complete Products resource.
- resources | Resources | Understand how one `Resource` trait powers list, create, and edit pages.
- core-concepts | Core concepts | Explore the three-part architecture and language-neutral `schema/v1` contract.
:::
