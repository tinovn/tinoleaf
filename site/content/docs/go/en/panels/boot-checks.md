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

| Check | Requirement in `go/v0.4.4` |
| --- | --- |
| Renderer schema version | Embedded `go/dist/BUILD.txt` must match `tinoleaf.SchemaVersion` (`1`) |
| Multiple panels | Several panels may share one user type `U` side by side (such as `/admin` and `/warehouse`); duplicate panel IDs, duplicate paths, or nested paths (such as `/admin` and `/admin/stock`) stop boot |
| Panel `Access`, `Locale`, and `Timezone` | `.Access(..)` must be non-nil; `.Locale(..)` must be `tinoleaf.Vi` or `tinoleaf.En`; `.Timezone(..)` must be a valid IANA time zone loadable by `time.LoadLocation` |
| Panel `Path`, `BrandColor`, `ChromeColor`, `Appearance`, `AssetPrefix`, `LoginHero`, and `ContextPicker` | `Path` looks like `/admin` (lowercase ASCII, digits, `-`, `_`) and is not `/vendor` or under `/vendor/`; `BrandColor` and `ChromeColor` (when set) must be `#rrggbb`; `Appearance` must be non-nil with valid `Palette`/`Font`/`Corners` keys and cannot combine `Palette` with `BrandColor` or `ChromeColor`; `AssetPrefix` (if non-empty) starts with `/`, does not end with `/`, and contains no `//`, `\`, `?`, `#`, `"`, or whitespace; `.LoginHero(..)` and `.LoginScene()` cannot be combined; `LoginHero` and `ContextPicker` must be non-nil with safe root-relative URLs (`≤ 2048` chars), `1..40` char labels, `1..120` char title, and `1..240` char text |
| Profile, notifications, staff, and demo logins | `PasswordMinLength` is `8..128`; `TwoFactor(issuer)` is 1–60 chars without `:`; `NotificationsPollSeconds` is `30..300` and requires `DatabaseNotifications()`; `EnvironmentLabel` and `EmptyEntryText` are 1–40 chars; at most 5 demo logins with non-empty label, email, and password |
| Resource `Query` and policies | `Query`, `CanViewAny`, `CanView`, `CanCreate`, `CanUpdate`, and `CanDelete` must all be non-nil |
| Unique slugs and models | Every `Resource.Slug` must be 1–64 lowercase ASCII/digit/`-` characters and unique (`profile` is reserved when `Panel.Profile` is set); each model struct `M` may have at most one resource per panel |
| Menu clusters (`Cluster`, `ClusterSection`) | Cluster `slug` must be a valid `Slug` (`a-z`, `0-9`, `-`, 1–64 chars, not starting with `-`), never collide with any resource or other cluster slug, never use a reserved page (`profile`, `login`, `logout`, or `_` prefix), declare at least one `.Resource(..)`, never call `.ClusterSection(..)` outside a cluster, and use non-empty cluster and section labels |
| Custom pages (`CustomPage`) | `slug` must be a valid `Slug` and never collide with any `Resource`, `Cluster`, or reserved name (`dashboard`, `profile`, `login`, `logout`, or `_` prefix); `.CanAccess(..)` is required; block IDs must be unique per page; `NewPageTable` must reference a `*Resource[M, U]` registered in the panel, forbid write actions, and exclude sensitive columns; any `NewPageForm` with `.Save(..)` must declare `.CanSave(..)` and cannot use sensitive fields, `NewFileUpload`, or `NewMultiSelectRelation`; every `HeaderAction` requires `CanRun` |
| Relationship targets | Every `.Relationship(..)` on a table column, table filter, form field, infolist entry, action dialog field, relation manager, or `TableWidget` column must point to a model with a registered resource in the same panel, and input structs must map foreign keys under the database column name |
| Relationship sort/search | `BelongsTo` table columns (`.BelongsTo(..)` / `.Relationship(..)`) may enable `.Sortable()` and `.Searchable()` (plus `DefaultSort` when `Sortable`); `.Searchable()` requires a plain-identifier `string` / `*string` target column |
| Table, form, infolist, and widget bounds | `Table.PerPage` must be `10`, `25`, `50`, or `100`; `Table.EmptyAction` and relation `.EmptyAction` require `EmptyState`, a `1..60` character label, and a valid relative URL when static; `Form`, `Section`, and `Fieldset` `Columns` must be `1..4` (top-level sections/fields cannot mix with `Tabs`); form fields cannot use the reserved name `_expected_version`; `Infolist` `Columns` must be `1..3` and `ViewAction()` requires a non-empty `Infolist`; widget IDs must be unique valid slugs; `TableWidget` limits must be `1..100` with at least one column |
| Actions, soft deletes, relations, CSV, and uploads | Custom actions require explicit `CanRun`, `Handle` (except link actions using `URL`, which forbid `Handle`, `Field`, and `Confirm*`; `NewTab` requires `URL`), non-reserved slug names, and no `Authorize` method on action inputs; trash actions require `SoftDelete`; relations with `HiddenOnEdit()` require a parent `Infolist`; `NewFileUpload` refuses scriptable types and invalid directories, `NewImageColumn`/`NewImageEntry` require a matching `NewFileUpload` on the form, and `NewFileUpload` is disallowed in relation managers and action dialogs; `NewMultiSelectRelation` is disallowed in action dialogs; `has_many` relation forms cannot include the parent foreign-key column; CSV import columns must be non-sensitive create-form fields |
| Global search (`⌘K`) | Every entry in `GlobalSearchColumns` must point to a `string` or `*string` model column, use a plain unique SQL identifier, and never match a sensitive credential or personal field (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `GlobalSearchPlaceholder` (when set) must be non-empty |
| Cache store check | `CACHE_STORE=discard` stops startup; `memory` logs a multi-process warning (use `database` or `redis` in production) |

:::cards
- panels | Panels | Review all `NewPanel` configuration methods.
- panels/appearance | Panel appearance | Configure palettes, UI fonts, corners, and the user Appearance drawer.
- panels/custom-pages | Custom pages | Build standalone `NewCustomPage[U]` screens with deny-by-default block gates.
- panels/multiple-panels | Multiple panels | Run several panels side by side on the same user type.
- guides/databases-and-search | Databases and search | Accent-insensitive Vietnamese search works across SQLite, PostgreSQL, and MySQL with no startup warning.
- production | Production | Configure shared cache stores and reverse proxies for Go production binaries.
:::
