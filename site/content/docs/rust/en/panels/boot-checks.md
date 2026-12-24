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

| Check | Requirement in `0.4.5` |
| --- | --- |
| Panel `access` | `.access(..)` must be set (`None` fails boot so a panel never opens by accident) |
| Panel `id`, `path`, `brand_color`, `chrome_color`, `appearance`, `asset_prefix`, `login_hero`, and `context_picker` | `id` is a valid slug; `path` looks like `/admin` (lowercase ASCII, digits, `-`, `_`) and is not `/vendor` or under `/vendor/`; `brand_color` and `chrome_color` (when set) are `#rrggbb`; `appearance.palette` cannot be combined with `brand_color` or `chrome_color`; `asset_prefix` (if non-empty) starts with `/`, does not end with `/`, and contains no `//`, `\`, `?`, `#`, `"`, or whitespace; `.login_hero(..)` and `.login_scene()` cannot be combined; `login_hero.image_url` and `context_picker.endpoint` must be safe root-relative URLs (`≤ 2048` chars); `login_hero.label` and `context_picker.label` must be `1..=40` chars, `login_hero.title` `1..=120` chars, and `login_hero.text` `1..=240` chars (the title and the text may be empty); `login_footer` at most 200 characters |
| Profile, notifications, staff, and demo logins | `password_min_length` is `8..=128`; `two_factor(issuer)` is 1–60 chars without `:`; `notifications_poll_seconds` is `30..=300` and requires `database_notifications()`; `environment_label` and `empty_entry_text` are 1–40 chars; at most 5 demo logins with non-empty label, email, and password |
| Unique slugs and models | Every `Resource::SLUG` must be 1–64 lowercase ASCII/digit/`-` characters and unique (`profile` is reserved when `Panel::profile` is enabled); each `Model` type may appear in at most one resource per panel |
| Menu clusters (`cluster`) | Every `Panel::cluster` slug must be a valid `Slug`, must not match reserved pages (`profile`, `login`, `logout`, or start with `_`), and must not collide with any resource or cluster slug; every cluster must contain at least one resource; `Panel::cluster_section` may only be called inside a cluster; cluster and section labels must be non-empty |
| Custom pages (`CustomPage`) | `slug` must be a valid `Slug` and never collide with any `Resource`, `Cluster`, or reserved name (`dashboard`, `profile`, `login`, `logout`, or `_` prefix); `.can_access(..)` is required; block IDs must be unique per page; `PageTable<R>` must reference a `Resource` registered in the panel, forbid write actions, and exclude sensitive columns; any `PageForm` with `.save(..)` must declare `.can_save(..)` and cannot use sensitive fields, `FileUpload`, or `MultiSelect::belongs_to_many`; every `HeaderAction` requires `.can_run(..)` |
| App components, tabs, sign-in, and content sources (since `0.4`) | `app` component names use lowercase parts joined by `.` or `-` (at most 64 characters), and block IDs and entry names are unique; `Panel::tabs` slugs follow the cluster rules and need at least one page; `sign_in` cannot be combined with `Profile::two_factor` for the same user type; `login_ip_limit` is at least 1; `home` cannot be combined with dashboard widgets; `content_sources` values are valid CSP sources |
| Relationship targets | Every `.relationship(..)` on a table column, table filter, form field, infolist entry, action dialog field, relation manager, or `TableWidget` column must point to a model with a registered `Resource` in the panel |
| Relationship sort/search | `belongs_to` table columns (`.belongs_to(..)` / `.relationship(..)`) may enable `.sortable()` and `.searchable()` (plus `default_sort` when `sortable`); `.searchable()` requires a plain-identifier `String` / `Option<String>` target column |
| Table, form, and infolist bounds | `Table::per_page` must be `10`, `25`, `50`, or `100`; `Form`, `Section`, and `Fieldset` `columns` must be `1..=4` (top-level sections/fields cannot mix with `tabs`); form fields cannot use the reserved name `_expected_version`; `Infolist` `columns` must be `1..=3` and `ViewAction` requires a non-empty infolist; `searchable` column names must be plain SQL identifiers |
| Actions, soft deletes, relations, empty actions, CSV, and uploads | Custom actions require explicit `can_run`, a handler or `.url(..)` (link actions forbid `.handle(..)`, `.field(..)`, and `.confirm*`; `.new_tab()` requires `.url(..)`), and non-reserved slug names; trash actions require `soft_delete_column()`; `RelationManager::hidden_on_edit()` requires a non-empty `infolist`; `Table::empty_action` and relation `.empty_action` require `.empty_state(..)`, a 1–60 character label, and (for static URLs) a safe relative URL; `FileUpload` refuses scriptable types and invalid directories, `ImageColumn`/`ImageEntry` require a matching `FileUpload` on the form, and `FileUpload` is disallowed in relation managers and action dialogs; `MultiSelect::belongs_to_many` is disallowed in action dialogs; `has_many` relation forms cannot include the parent foreign-key column; CSV import columns must be non-sensitive fields of the create form |
| Dashboard widgets | Widget IDs must be unique valid slugs; `TableWidget` limits must be `1..=100` and their target resource must be registered in the panel; `ChartWidget` ranges and options must be valid |
| Global search (`⌘K`) | Every column in `globally_searchable_columns()` must be a plain SQL identifier, unique per resource, and never a sensitive credential or personal field (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `global_search_placeholder` (when set) must be non-empty |

## Provider-level checks in `ServiceProvider::boot` {#provider-checks}

- **Multiple panels side by side:** several panels may share one user type `U` (such as `/admin` and `/warehouse`), each with its own `id`, `path`, and `access(..)`. Boot aborts if two panels share an `id` or `path`, or if one panel's path is nested inside another's (such as `/admin` and `/admin/stock`).
- **Cache store check:** if the default cache store is `StoreConfig::Discard`, boot aborts so login rate limits can never be silently disabled; `StoreConfig::Memory` logs a warning reminding multi-process deployments to use `database` or `redis`.

:::cards
- panels | Panels | Review all `Panel` configuration methods.
- panels/appearance | Panel appearance | Configure palettes, UI fonts, corners, and the user Appearance drawer.
- panels/custom-pages | Custom pages | Build standalone `CustomPage<U>` screens with deny-by-default block gates.
- panels/multiple-panels | Multiple panels | Run several panels side by side on the same user type.
- guides/databases-and-search | Databases and search | Accent-insensitive Vietnamese search works across SQLite, PostgreSQL, and MySQL with no startup warning.
- production | Production | Configure shared cache stores and reverse proxies for production.
:::
