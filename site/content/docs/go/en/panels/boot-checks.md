---
title: Boot checks
navTitle: Boot checks
description: Review every startup validation rule enforced by tinoleaf.New and Package.Register in Go, with actionable fix-it error messages.
order: 81
---

When `laravel.New` registers `tinoleaf.New(panels...)`, Tinoleaf compiles every panel, resource, table, form, and widget upfront. Any mistake returns an actionable error from `laravel.New` before your server accepts traffic.

## Rules verified during `Package.Register` {#register-checks}

```go check="New,NewPanel,Access"
// Startup fails immediately in tests if any resource, policy, or relationship is misconfigured:
client := tests.New(t)
```

| Check | Requirement in `go/v0.1.0` |
| --- | --- |
| Renderer schema version | Embedded `go/dist/BUILD.txt` must match `tinoleaf.SchemaVersion` (`1`) |
| Panel `Access` and `Timezone` | `.Access(..)` must be non-nil; `.Timezone(..)` must be a valid IANA time zone loadable by `time.LoadLocation` |
| Panel `Path` and `AssetPrefix` | `Path` must look like `/admin` (lowercase ASCII, digits, `-`, `_`) and not collide across panels; `AssetPrefix` (if non-empty) must start with `/`, not end with `/`, and contain no `//`, `\`, `?`, `#`, `"`, or whitespace |
| Resource `Query` and policies | `Query`, `CanViewAny`, `CanView`, `CanCreate`, `CanUpdate`, and `CanDelete` must all be non-nil |
| Unique slugs and models | Every `Resource.Slug` must be 1–64 lowercase ASCII/digit/`-` characters and unique; each model struct `M` may have at most one resource per panel |
| Relationship targets | Every `.Relationship(..)` on a table column, table filter, form select, or `TableWidget` column must point to a model with a registered resource in the same panel, and input structs must map foreign keys under the database column name |
| Relationship sort/search | Relationship columns cannot be marked `.Sortable()` or `.Searchable()` in `go/v0.1.0` |
| Table, form, and widget bounds | `Table.PerPage` must be `10`, `25`, `50`, or `100`; `Form.Columns` must be `1` or `2`; widget IDs must be unique valid slugs; `TableWidget` limits must be `1..100` with at least one column |
| Global search (`⌘K`) | Every entry in `GlobalSearchColumns` must point to a `string` or `*string` model column, use a plain unique SQL identifier, and never match a sensitive credential or personal field (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `GlobalSearchPlaceholder` (when set) must be non-empty |
| Cache and database checks | `CACHE_STORE=discard` stops startup; `memory` logs a multi-process warning; non-SQLite connections log an accent-folding warning |

:::cards
- panels | Panels | Review all `NewPanel` configuration methods.
- production | Production | Configure shared cache stores and reverse proxies for Go production binaries.
:::
