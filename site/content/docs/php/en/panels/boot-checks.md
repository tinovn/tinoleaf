---
title: Boot checks
navTitle: Boot checks
description: Complete list of static checks executed by Panel::check() at boot() and database schema checks executed by php artisan tinoleaf:check.
order: 81
---

Tinoleaf PHP validates panel configuration in two tiers: `Tinoleaf::check()` / `Panel::check()` runs at application `boot()` without touching the database, and `php artisan tinoleaf:check` verifies every declared column name against your live database tables. Any misconfiguration raises a clear exception before traffic reaches the panel.

## Two validation tiers {#two-tiers}

```php check="Tinoleaf"
// Run static checks across all registered panels in tests or boot hooks:
Tinoleaf::check();
```

```sh
# Static checks + column verification against the live database (run in CI):
php artisan tinoleaf:check
```

| Check category | Requirement in `0.4.2` |
| --- | --- |
| Renderer schema version | `php/dist/BUILD.txt` must match `Tinoleaf::SCHEMA_VERSION` (`1`) |
| Multiple panels | Multiple `PanelProvider` panels may sit side by side (`/admin`, `/warehouse`); duplicate `id`, duplicate `path`, or nested paths (`/admin` and `/admin/stock`) fail at boot |
| `access`, `locale`, and `timezone` | `->access(...)` is required; `->locale(...)` must be `Locale::Vi` or `Locale::En`; `->timezone(...)` must be a valid IANA timezone |
| `path`, colors, `appearance`, `assetPrefix`, `loginHero`, and `contextPicker` | `path` must look like `/admin` (ASCII lowercase, digits, `-`, `_`) and never under `/vendor`; `brandColor` / `chromeColor` must be `#rrggbb`; `Appearance::palette(...)` cannot be combined with `brandColor` or `chromeColor`; `assetPrefix` must start with `/`, not end with `/`, and exclude `//`, `\`, `?`, `#`, `"`, whitespace; `loginHero()` and `loginScene()` cannot be combined; same-origin URLs ≤ 2048 chars, label `1..40`, title `1..120`, text `1..240` |
| Profile, notifications, staff area, and demo logins | `passwordMinLength` in `8..128`; `twoFactor($issuer)` `1..60` chars without `:`; `notificationsPollSeconds` in `30..300` requires `databaseNotifications()`; `environmentLabel` and `emptyEntryText` `1..40` chars; at most 5 `demoLogin(...)` entries |
| Resource Policy | Every `Resource` must resolve a Policy class (via `$policy` or `Gate::getPolicyFor($model)`) defining `viewAny`, `view`, `create`, `update`, and `delete` |
| Unique slugs and models | Each `$slug` is `1..64` chars (`a-z`, `0-9`, `-`), unique, and cannot collide with `profile` when `profile()` is enabled; each Eloquent model binds to at most one resource per panel |
| Navigation clusters | Cluster `$slug` must be a valid slug, never collide with resources, other clusters, or reserved names (`profile`, `login`, `logout`, `_`-prefixed), contain at least one `resource()`, never call `clusterSection()` outside a cluster, and use non-empty labels |
| Custom pages (`CustomPage`) | `$slug` must be a valid slug and never collide with any `Resource`, `Cluster`, or reserved name (`dashboard`, `profile`, `login`, `logout`, or `_`-prefixed); `canAccess(...)` is required; block IDs must be unique per page; `PageTable` must reference a `Resource` registered in the panel, forbid write actions, and exclude sensitive columns; any `PageForm` with `save(...)` must declare `canSave(...)` and cannot use sensitive fields, `FileUpload`, or `MultiSelect::belongsToMany`; every `HeaderAction` requires `canRun(...)` |
| Relationship target resources | Every `->relationship(...)` on columns, filters, form fields, infolist entries, action fields, relation managers, or `TableWidget` columns must target a model registered in the same panel |
| Sorting/searching on relationships | `belongsTo` table columns (`->belongsTo(...)` / `->relationship(...)`) may enable `->sortable()` and `->searchable()` (plus `defaultSort` when `sortable`); `->searchable()` requires a plain-identifier string/text target column verified by `tinoleaf:check` |
| Table, form, infolist, and widget bounds | `Table::perPage` allows only `10`, `25`, `50`, `100`; `emptyAction()` requires `emptyState()`, `1..60` char label, and safe relative URL; `Form`/`Section`/`Fieldset` `columns()` allow `1..4` (cannot mix `tabs()` with top-level `section()`/`field()`); form fields cannot use the reserved name `_expected_version`; `Infolist` allows `1..3` columns and `viewAction()` requires a non-empty `infolist()`; widget IDs must be unique slugs; `TableWidget` limit `1..100` with at least 1 column |
| Actions, soft deletes, relations, CSV, and uploads | Custom actions require `canRun(...)` and `handle(...)` (except link actions with `url(...)`, which cannot mix `handle`/`field`/`confirm*`; `newTab()` requires `url()`); trash actions require `SoftDeletes`; `hiddenOnEdit()` relations require parent `infolist()`; `FileUpload` blocks executable MIME types and is disallowed inside `has_many` forms and action dialogs; `ImageColumn`/`ImageEntry` require a matching `FileUpload`; `MultiSelect::belongsToMany` is disallowed in action dialogs; `disabledWhen()` is disallowed on `FileUpload` and `MultiSelect::belongsToMany`; `has_many` forms cannot include the parent foreign key |
| Global search (`⌘K`) | Columns in `globallySearchableColumns()` must be plain SQL column identifiers, non-duplicate, and never sensitive (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `globalSearchPlaceholder` cannot be empty |
| Cache store | `CACHE_STORE=null` fails at boot; use `database` or `redis` when running multiple PHP-FPM workers |
| Live DB schema (`php artisan tinoleaf:check`) | Verifies every declared string column name in tables, filters, forms, infolists, global search, and relation foreign keys exists on the Eloquent model's table |

:::cards
- panels | Panels | Review all `Panel` configuration methods.
- panels/appearance | Panel appearance | Configure palettes, UI fonts, corners, and the user Appearance drawer.
- panels/custom-pages | Custom pages | Build standalone `CustomPage` screens with deny-by-default block gates.
- panels/multiple-panels | Multiple panels | Mount multiple `PanelProvider` classes side by side.
- guides/databases-and-search | Databases and search | Accent-insensitive Vietnamese search on SQLite, PostgreSQL, and MySQL.
- production | Production deployment | Shared cache, PHP-FPM, and reverse proxy setup.
:::
