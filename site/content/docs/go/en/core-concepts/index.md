---
title: Core concepts
navTitle: Overview
sectionTitle: Core concepts
description: Understand how Tinoleaf for Go separates typed struct-pointer declarations, JSON schema v1, and the embedded React renderer.
order: 20
---

Tinoleaf for Go shares the exact same three-layer architecture and language-neutral contract (`schema/v1/tinoleaf.schema.json`) as the Rust edition. Your Go server evaluates permissions, scopes queries, and returns JSON; the embedded React bundle (`go/dist`) draws the interface.

## Three parts and one contract {#three-parts}

| Layer | Where it lives | Responsibility |
| --- | --- | --- |
| Application declarations | Your app (`admin/`, `policies/`, `models/`) | Declares `Panel[U]`, `Resource[M, U]` structs, `CreateWith` / `UpdateWith` inputs, `auth.Ability[U]` policies, and `Query` row scopes |
| Tinoleaf Go package | `github.com/tinovn/tinoleaf/go` | Resolves field pointers via `db.Fields`, registers panel routes without Inertia, enforces policies before validation, and emits `schema/v1` JSON |
| Embedded React renderer | `go/dist` (`//go:embed dist`) | Identical byte-for-byte to `crates/tinoleaf-react/dist`; renders Tino Design System v2 in light and dark mode |

## Request lifecycle and security ordering {#request-lifecycle}

Panel routes are registered under `{path}` with `.Without(inertia.Middleware{}).JSON()` and security headers prepended to both `m.Web` and `m.Global`:

1. **Panel gate:** unauthenticated requests receive `401`; signed-in users failing `Access` or `LoginGuard` receive `403` on every request, immediately revoking active sessions when an account is locked.
2. **Resource lookup and ability check:** Tinoleaf finds the compiled resource by `Slug` and evaluates `CanViewAny` or `CanCreate` before reading request input.
3. **Scoped loading (`Query(ctx, user)`):** every list query, single-record fetch, edit page schema, bulk delete, table widget, and relationship lookup runs through `Query(ctx, user)`. Records outside the scope return `404`.
4. **Record ability before validation:** `CanView(record)`, `CanUpdate(record)`, or `CanDelete(record)` runs **before** input `Rules` validation. Users without permission receive `403`, never `422`.
5. **Strict projection:** `_rows` and `_records` return only declared columns or fields plus `_key` and `_can`.

## Compile-time generics and boot checks {#compile-and-boot-checks}

- **At `go build` time:** column and field builders use Go 1.27 generics (`NewMoneyColumn[T IntegerValue](&p.Price)`, `NewToggleColumn[T BoolValue](&p.IsVisible)`, `NewDateColumn[T TemporalValue](&p.PlacedAt)`). Passing a `*string` pointer to `NewMoneyColumn` fails compilation, and `db.Fields` maps prototype pointers to database column names without `unsafe` or reflection guesswork.
- **At `laravel.New` startup (`Package.Register`):** Tinoleaf checks `BUILD.txt` of the embedded renderer against `tinoleaf.SchemaVersion`, rejects `CACHE_STORE=discard`, and compiles every panel—stopping startup with a fix-it error if `Access`, `Query`, or any of the five resource policies is `nil`, if slugs or models collide, or if a relationship lacks a target resource.

:::cards
- core-concepts/localization-and-money | Languages, money and time zones | Default Vietnamese locale, integer VND currency, and `Asia/Ho_Chi_Minh` dates.
- tables/sqlitefold | SQLite accent folding | How `go/sqlitefold` and `go/fold` normalize Vietnamese text.
- reference/http-contract | Schema v1 and HTTP contract | Inspect every JSON endpoint, status code, and header rule.
:::
