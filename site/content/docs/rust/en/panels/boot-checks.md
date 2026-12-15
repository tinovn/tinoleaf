---
title: Boot checks
navTitle: Boot checks
description: Review every startup validation rule enforced by Panel::check and TinoleafServiceProvider::boot in Rust, with fix-it error messages.
order: 81
---

What Rust's type system cannot verify across separate declarations, `Panel::check` and `TinoleafServiceProvider::boot` verify once when the application starts. Any misconfiguration halts startup with an explicit fix-it message instead of failing on a live request later.

## Rules verified by `Panel::check` {#panel-check-rules}

You can also call `panel().check()` directly inside unit tests:

```rust check="Panel,PanelError,check"
#[test]
fn admin_panel_configuration_is_valid() {
    crate::admin::panel().check().expect("panel configuration is valid");
}
```

| Check | Requirement in `0.1.0` |
| --- | --- |
| Panel `access` | `.access(..)` must be set (`None` fails boot so a panel never opens by accident) |
| Panel `path` and `asset_prefix` | `path` must look like `/admin` (lowercase ASCII, digits, `-`, `_`); `asset_prefix` (if non-empty) must start with `/`, not end with `/`, and contain no `//`, `\`, `?`, `#`, `"`, or whitespace |
| Unique slugs and models | Every `Resource::SLUG` must be 1–64 lowercase ASCII/digit/`-` characters and unique; each `Model` type may appear in at most one resource per panel |
| Relationship targets | Every `.relationship(..)` on a table column, table filter, form select, or `TableWidget` column must point to a model that has its own registered `Resource` in the panel |
| Relationship sort/search | Relationship columns cannot be marked `.sortable()` or `.searchable()` in `0.1.0` |
| Table and form bounds | `Table::per_page` must be `10`, `25`, `50`, or `100`; `Form::columns` must be `1` or `2`; `searchable` column names must be plain SQL identifiers |
| Dashboard widgets | Widget IDs must be unique valid slugs; `TableWidget` limits must be `1..=100` and their target resource must be registered in the panel |
| Global search (`⌘K`) | Every column in `globally_searchable_columns()` must be a plain SQL identifier, unique per resource, and never a sensitive credential or personal field (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `global_search_placeholder` (when set) must be non-empty |

## Provider-level checks in `ServiceProvider::boot` {#provider-checks}

- **One panel per user type:** registering two panels with the same `U` stops boot (`0.1.0` stores panels in the container by user `TypeId`).
- **Cache store check:** if the default cache store is `StoreConfig::Discard`, boot aborts so login rate limits can never be silently disabled; `StoreConfig::Memory` logs a warning reminding multi-process deployments to use `database` or `redis`.
- **Database driver notice:** on non-SQLite connections, boot logs a warning that accent-insensitive Vietnamese search folding is SQLite-only in `0.1.0`.

:::cards
- panels | Panels | Review all `Panel` configuration methods.
- production | Production | Configure shared cache stores and reverse proxies for production.
:::
