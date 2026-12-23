---
title: Getting started
navTitle: Overview
sectionTitle: Getting started
description: Go from a fresh Laravel for Rust application to a working, authorized admin panel with resources, forms, tables, and integration tests.
order: 10
---

Tinoleaf plugs directly into a standard Laravel for Rust `0.3` starter application. Your application keeps ownership of its database connection, models, migrations, session middleware, and policies while Tinoleaf registers the panel routes, console generators, and embedded React renderer.

:::demo

## What you need before starting {#prerequisites}

| Tool or crate | Version | Role |
| --- | --- | --- |
| `laravel-rust` | `>= 0.5.0, < 0.6` | Provides ORM models, session authentication, CSRF protection, validation, and rate limiting |
| Rust toolchain | `>= 1.99` | Edition 2024 compiler plus `rustfmt` to format generated code |
| Database driver | `database-sqlite`, `database-postgres`, or `database-mysql` | Chosen on `laravel-rust` in your application's `Cargo.toml` (all three support Vietnamese accent-insensitive search) |
| Cache store | `database` or `redis` | Required in multi-process deployments for login rate-limit counters (`discard` is rejected at boot) |

## Setup path {#setup-path}

1. **Install the crates and scaffold `/admin`:** add `tinoleaf` and `tinoleaf-react`, register `TinoleafServiceProvider::<React>`, and run `tinoleaf:install` to create `src/admin/mod.rs` and `src/policies/admin.rs`.
2. **Generate your first resource:** run `make:tinoleaf-resource Product --generate` to inspect `src/models/product.rs` and write typed table, form, input, and policy files.
3. **Open explicit permissions:** edit the generated policy (where all five methods return `false`) so authorized administrators can list, create, update, and delete records.
4. **Verify with integration tests:** drive `/admin/_rows/products` and `/admin/_records/products` directly inside `#[laravel::test]`.

:::cards
- getting-started/installation | Installation | Step-by-step crate installation, service provider registration, and panel scaffolding.
- getting-started/quickstart | Quickstart | Generate, customize, authorize, and test a `ProductResource`.
- getting-started/shop-example | Shop sample app | Explore the two-panel bakery application in `examples/shop`.
:::
