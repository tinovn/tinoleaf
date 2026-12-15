---
title: Core concepts
navTitle: Overview
sectionTitle: Core concepts
description: Understand how Tinoleaf separates typed Rust declarations, language-neutral JSON schema v1, and the embedded React renderer.
order: 20
---

Tinoleaf is built around three distinct layers connected by one language-neutral JSON contract (`schema/v1/tinoleaf.schema.json`). The browser never executes server templates, and the server never generates ad-hoc HTML beyond a minimal boot shell.

## Three parts and one contract {#three-parts}

| Layer | Where it lives | Responsibility |
| --- | --- | --- |
| Application declarations | Your app (`src/admin/`, `src/policies/`, `src/models/`) | Declares `Panel`, `Resource` implementations, typed `CreateInput` / `UpdateInput` structs, policies, and `query(user)` row scopes |
| Tinoleaf Rust core | `crates/tinoleaf` | Compiles builders into HTTP endpoints, enforces `PanelAccess`, policies, and `query(user)` before validation, and serializes `schema/v1` JSON |
| Embedded React renderer | `crates/tinoleaf-react` (`dist/`) | Reads `data-boot` and `_schema`, renders Tino Design System v2 in light and dark themes, and displays only actions permitted by `_can` |

## Request lifecycle and security ordering {#request-lifecycle}

Every panel endpoint runs inside your application's `web` middleware group (session cookies and framework CSRF protection) with `SecurityHeaders` prepended at the panel prefix:

1. **Panel gate (`PanelAccess`):** unauthenticated visitors receive `401`; signed-in users failing `access(..)` or `login_guard(..)` receive `403`. Because `login_guard` runs on every request, locking or disabling an account immediately terminates active sessions.
2. **Resource lookup and policy check:** Tinoleaf resolves the resource by `SLUG` and checks the resource-level permission (`can_view_any` or `can_create`) before touching request payloads.
3. **Scoped record loading (`R::query(user)`):** single-record reads, updates, deletes, bulk deletes, widgets, and relationship lookups always query through `R::query(user)`. Any key outside that query returns `404` as if it did not exist.
4. **Record policy before validation:** `can_view`, `can_update`, or `can_delete` runs on the loaded model **before** `request.validate::<T>()`. An unauthorized user receives `403`, never `422`, and never triggers `unique` or `exists` database probes.
5. **Strict projection:** responses include only declared table columns (or form fields) plus `_key` and per-row `_can` flags. Undeclared model columns never leave the server.

## Compile-time vs boot-time checks {#compile-and-boot-checks}

Tinoleaf catches mistakes as early as possible:

- **At `cargo build` time:** every column and field builder takes a typed `laravel::model::Column<M, T>` such as `MoneyColumn::make(Product::price)`. Passing a `String` column to `MoneyColumn`, a column from another model to `Table<Product>`, or forgetting one of the five `Resource` policy methods fails compilation. Furthermore, `TinoleafServiceProvider::<R>` asserts `R::SCHEMA_VERSION == tinoleaf::SCHEMA_VERSION` in a `const` block.
- **At application boot (`Panel::check`):** rules that span multiple types—such as verifying that every `.relationship(Category::name)` target model has a registered resource in the same panel, checking slug uniqueness, rejecting `CACHE_STORE=discard`, and validating `per_page` values—run once during `ServiceProvider::boot` and halt startup with actionable fix-it messages.

:::cards
- core-concepts/localization-and-money | Languages, money and time zones | Default Vietnamese locale, integer VND currency, and `Asia/Ho_Chi_Minh` dates.
- core-concepts/renderer-crate | Renderer crate | How `tinoleaf::Renderer` and `tinoleaf-react` embed the frontend bundle.
- reference/http-contract | Schema v1 and HTTP contract | Inspect every JSON endpoint, status code, and header rule.
:::
