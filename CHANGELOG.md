# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Profile page (`Panel::profile(Profile::new())` / `Panel.Profile(tinoleaf.NewProfile())`) at `{path}/profile`, linked from the account menu: change the password after the current one (`.password_min_length(..)` / `.PasswordMinLength(..)`, default 12, at most 72 bytes); the framework then gives the session a new id and ends the user's other sessions and remember cookies. Every request that weakens or resets the account asks for the current password again, five tries per 15 minutes.
- Two-step sign-in with an authenticator app (`Profile::two_factor(issuer)` / `.TwoFactor(issuer)`), kept in the table that `tinoleaf::two_factor::create_table` / `tinoleaf.CreateTwoFactorTable` makes (secret encrypted with the app key, recovery codes hashed). `_login` answers `200 {"two_factor_required": true}` and the sign-in waits five minutes in the session for `_login/2fa`: RFC 6238 codes (each time step once) or one of eight recovery codes (each once), five tries per account and per IP, access and `login_guard` checked again. One panel offering it makes every panel of that user type ask. `tinoleaf:reset-2fa <email or id>` turns it off from the shell. The user type must be a model whose key is its auth id.
- Signed-in sessions (`Profile::sessions()` / `.Sessions()`, database session driver): device, IP and last activity of each live session, never the session id, and a button that ends the others (by storing the password again with a new hash; no per-session revoke).
- Staff area: `Panel::staff_area()` / `Panel.StaffArea()` and `Panel::environment_label(..)` / `Panel.EnvironmentLabel(..)` (1–40 characters) in `PanelInfo`. Schema v1.6.
- `Panel::user_roles(..)` / `Panel.UserRoles(..)`: the user's roles as one line in the account menu (`Me.roles`); empty shows none.
- Shop examples (Rust and Go): a staff table that only the owner opens, with "Khoá tài khoản" (a reason of 5 to 500 characters is required; the account's sessions and remember token end at once and `login_guard` refuses it) and "Mở khoá"; nobody locks their own account. Roles show in the account menu, and both panels have the profile page with two-step sign-in and the sessions list. With `DEMO_LOGINS` or `WAREHOUSE_DEMO_LOGINS` set, the profile page and locking stay off, since visitors share the accounts. New migrations add the two-step table and `role`, `locked_at`, `lock_reason` to `users`.
- Vietnamese accent-insensitive search on PostgreSQL and MySQL / MariaDB in both Rust (`crates/tinoleaf`) and Go (`go/`): PostgreSQL folds columns in one `translate(lower(cast("table"."column" as text)), ...)` call and MySQL / MariaDB uses backtick-quoted `` `table`.`column` `` with nested `replace()` around `lower(cast(... as char))` (`like ? escape '\\'` in Go), derived from the same 134-letter + 8 combining-mark (`U+0300..U+0323`) folding table used for the bound query across `_rows`, `_options`, `_relations`, `_export`, and `_search`. Both test suites and both Shop examples now run against SQLite, PostgreSQL, and MySQL via `TINOLEAF_TEST_DATABASE_URL` (and `TINOLEAF_TEST_DB_CONNECTION` on Rust), with `.env.postgres.example` and `.env.mysql.example` added to `examples/shop` and `go/examples/shop`, plus `guides/databases-and-search` docs on the site.
- Several panels per user type, side by side (such as `/admin` and `/warehouse`), each with its own access check; `_schema` lists in `Page.panels` the panels the user may open, and `Panel::brand_color` / `Panel.BrandColor` sets a panel's brand colour (`#` and six hex digits). Duplicate ids or paths, nested panels and panels under `/vendor` stop the boot.
- Database notifications: `Panel::database_notifications()` / `Panel.DatabaseNotifications()` adds a bell with each user's inbox of the panel (`_notifications`, `_notifications/{id}/read`, `_notifications/read-all`; `Page.notifications` carries the unread count), stored in the table that `tinoleaf::notifications::create_table` / `tinoleaf.CreateNotificationsTable` makes. Send with `PanelNotification::success(..).body(..).href(..).send(panel_id, &user)` / `tinoleaf.NewPanelNotification(..).Send(ctx, panelID, user)`; `href` must be a path inside the app. Every query names the panel and the user, so another user's or another panel's notification answers `404`.
- File and image uploads: `FileUpload::make(..)` / `tinoleaf.NewFileUpload(&..)` (`.image()`, `.multiple()`, `.max_files(..)`, `.max_kb(..)`, `.accepted_types(..)`, `.disk(..)`, `.directory(..)`), `ImageColumn` (`Row.media`) and `ImageEntry`. A file goes first to `_uploads/{resource}/{field}` (`?record=` on an edit page), which checks create or update before reading it, reads its type from its first bytes, refuses SVG, HTML and scripts, limits images to 8192 × 8192 and keeps it in `tinoleaf-staging/` under a random id with a note of who sent it; saving a record takes only that user's ids for that field or the record's own paths (`422` otherwise), copies the file under a random 40-character name and removes replaced files after the write. `_files/{resource}/{key}/{field}` sends a file only to users who may view the record, inline for raster images and as a download otherwise, with `nosniff` and a `sandbox` policy. `tinoleaf:prune-uploads` removes staged files no record took. Boot refuses types that run script, folders outside the disk, image columns without a file field, and file fields in relation managers or action dialogs.
- Each panel can switch to the others the user may open from the top bar, takes its brand colour across the renderer (contrast kept at WCAG AA), and shows its own logo on the sign-in page; `make:tinoleaf-resource --panel=<slug>` writes into that panel's folder.
- `Panel::demo_login` (Rust) and `Panel.DemoLogin` (Go): a public demo lists up to five shared accounts in `Boot.demo_logins` (schema v1.1, optional); the login page fills the first one and lets the visitor pick another. The Shop examples read them from `DEMO_LOGINS` (`Label|email|password;…`). Never set on a real panel: the passwords reach every visitor.
- `Panel::asset_prefix` (Rust) and `Panel.AssetPrefix` (Go) to prepend a reverse-proxy subpath prefix (such as `/rust` or `/go`) to `/vendor/tinoleaf/` asset URLs in the HTML shell while keeping content hashes, same-origin CSP `'self'`, and app asset serving at `/vendor/tinoleaf/` (validated at boot; documented in `schema/v1/http-contract.md` §2).
- `site/`: Playwright end-to-end suite (`site/e2e/site.spec.ts`), nginx-equivalent static preview server (`site/scripts/serve-out.mjs`), per-page CSP `script-src` SHA-256 meta injection (`site/scripts/csp-meta.mjs`), `sitemap.xml`, `robots.txt`, Vietnamese 404 page (`/vi/404.html`), and `site/README.md`.

### Changed

- Sign-in counters by account now share one key for every spelling of an email: Unicode compatibility form (NFKD), combining marks dropped, `đ` → `d`, lower case. On a users table whose collation ignores accents and width (MySQL `utf8mb4_0900_ai_ci`), `ádmin@x`, `a\u0301dmin@x` and full-width `ａｄｍｉｎ@x` no longer get separate guesses.
- Removed the `0.1.0` non-SQLite startup warning (`search ignores Vietnamese marks only on SQLite`) in `crates/tinoleaf/src/provider.rs` and `go/http_routes.go`, and updated `schema/v1/http-contract.md` §5 to specify uniform Vietnamese accent-insensitive search across SQLite, PostgreSQL, and MySQL / MariaDB.
- `_schema?page={resource}/{key}/edit` now answers `403` to a user who may view the record but not update it (`can_update` / `CanUpdate`), in Rust and Go. Before, it sent the edit form with `can.update: false`, the renderer drew a save button and its option lists failed with `403`; writes were already refused. Such users open the view page.
- `site/`: migrated from Vite SPA to Next.js 16 App Router static export (`output: "export"`, `trailingSlash: false`) emitting full static HTML to `site/out/` with static `<html lang="en|vi">`, Metadata API SEO tags (canonical, `hreflang`, Open Graph, Twitter card), synchronous `/theme-init.js` dark-mode init, equal Laravel for Rust and Laravel Go coverage on Home synced with `tinoleaf:stack`, and full-width balanced layouts across 1920, 1440, and 390 viewports.

## [go/v0.1.0] - 2026-12-14

The Laravel Go version (`go/`, module `github.com/tinovn/tinoleaf/go`), same scope as `0.1.0`.

### Added

- Package `tinoleaf.New(panels...)` for `laravel.Options.Packages` on `go.laravel.com v0.3.0` (Go 1.27): panel routes under each panel's path, the renderer bundle under `/vendor/tinoleaf/` (`go/dist`, identical to `crates/tinoleaf-react/dist`, checked in CI), a boot check of the renderer's schema version, and `tinoleaf:install`, `make:tinoleaf-resource`.
- Typed builders: `NewPanel[U]`, `Resource[M, U]` (required `Query` and five `auth.Ability` policies, `CreateWith` / `UpdateWith`, optional `Delete` and `NavigationBadge`), text, number, money, badge, toggle and date columns, select and ternary filters, text, textarea, select, toggle, number, money, date and date-time inputs, sections; field types are checked by generics at compile time and the panel is checked at boot with fix-it messages.
- The same HTTP contract as Rust: `_login`, `_logout`, `_me`, `_schema`, `_rows`, `_records`, `_action/{resource}/bulk_delete`, `_options`, `_widgets`, with sign-in throttling before password checks, a uniform `422` for every sign-in refusal, permission before validation, `Query(user)` on every load, relationship values checked against the target resource, scope rollback on writes, and the security headers on every panel response.
- Dashboard widgets: `NewStatsWidget` (number, money, percent; trend or badge chip) and `NewTableWidget` (latest records through the resource's `Query`); failures answer a generic `500` and are reported once.
- Accent-insensitive search: `go/fold` (Vietnamese letters and combining marks) and `go/sqlitefold`, which registers the SQLite function `tinoleaf_fold`; without it, nested `replace()`; other databases use `LIKE` with a boot warning.
- Generators that never overwrite files: `tinoleaf:install` (panel, admin policy from the `User` model with deny-by-default fallbacks, `make:tinoleaf-user`, a test) and `make:tinoleaf-resource Model [--generate]` (resource and inputs from the model's fields, sensitive fields left out, policies that refuse everything).
- `go/examples/shop`: the Rust Shop in Go (SQLite, Vietnamese data, four resources, dashboard, tests); `scripts/e2e.sh` with `E2E_SHOP=go` runs the renderer's end-to-end suite against it unchanged.

### Known limitations

- Same as `0.1.0`: PostgreSQL and MySQL are not tested (search keeps Vietnamese marks there), no chart widgets, no custom actions, no aggregate columns through relationships; planned for 0.2.0.
- Someone who knows an admin's email can keep that account at `429` from about three IP addresses (the account limit of 50 per hour), as in `0.1.0`; a known-device cookie or an unlock command is planned for 0.2.0.
- The repository and the module are private; the module is not on the public Go proxy.

## [0.1.0] - 2026-12-14

### Added

#### Schema v1 and HTTP contract

- Language-neutral JSON Schema 2020-12 contract (`schema/v1/tinoleaf.schema.json`), fixtures (`schema/v1/fixtures/`), generated TypeScript definitions (`schema/v1/types.gen.ts`), and additive evolution rules (`schema/v1/CHANGELOG.md`).
- HTTP contract (`schema/v1/http-contract.md`) defining the HTML shell with `data-boot`, JSON endpoints (`_login`, `_logout`, `_me`, `_schema`, `_rows`, `_records`, `_action/{resource}/bulk_delete`, `_options`, `_widgets`), CSRF token handling, authorization-before-validation ordering, and error payloads.

#### Typed builders and `Resource` trait

- `Panel` builder (`Panel::make`, `path`, `brand`, `logo_url`, `locale`, `timezone`, `access`, `login_guard`, `navigation_group`, `resource`, `widget`) defaulting to Vietnamese (`Locale::Vi`) and `Asia/Ho_Chi_Minh`, validated at startup by `Panel::check`.
- `Resource` trait requiring explicit `query(user)` row scoping, all five policy checks (`can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete`) with no permissive defaults, typed `CreateInput` and `UpdateInput`, model-level `create` / `update` / `delete`, and optional `navigation_badge`.
- Typed table builders accepting model columns at compile time: `Table`, `TextColumn`, `NumberColumn`, `MoneyColumn`, `BadgeColumn`, `ToggleColumn`, `DateColumn`, `SelectFilter`, `TernaryFilter`, `EditAction`, `DeleteAction`, and `BulkDeleteAction`.
- Typed form builders accepting model columns at compile time: `Form`, `Section`, `TextInput`, `Textarea`, `Select`, `Toggle`, `NumberInput`, `MoneyInput`, `DatePicker`, and `DateTimePicker`.

#### Provider, login, session, and security headers

- `TinoleafServiceProvider::<R>` registering panel routes, vendor assets under `/vendor/tinoleaf/`, console commands, compile-time renderer schema version checks, and boot checks for `Panel::check`, duplicate panel user types, and `discard` / `memory` cache stores.
- Dedicated panel sign-in (`POST {path}/_login`) and sign-out (`POST {path}/_logout`) checking atomic IP (`20` per `15` minutes, IPv6 `/64`), account-and-IP (`5` per `15` minutes) and account (`50` per `60` minutes) rate limits before password verification, verifying credentials via `Auth::validate` plus `access` and `login_guard` before opening a session, rotating the session ID on sign-in, and returning one uniform `422` error when credentials or panel access checks fail without logging out an existing application session.
- Request-level `PanelAccess` middleware enforcing authentication (`401`), `access`, and `login_guard` (`403`) on every panel endpoint, plus `GET {path}/_me` for the signed-in user.
- Security headers middleware prepended to the panel path (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, and `Cache-Control: no-store`), applied to HTML, JSON, and framework error responses alike.

#### Tables, forms, and VND money

- Paginated resource lists (`GET {path}/_rows/{resource}`) projecting only declared columns and per-row `_can` flags, with strict primary-key tie-breaking, whitelist-validated `sort` and `filter[name]` parameters, `per_page` clamping (`10`, `25`, `50`, `100`), and `belongs_to` relationship titles loaded through the target resource's `query(user)` and `can_view_any`.
- Accent-insensitive and case-insensitive Vietnamese search on SQLite across `searchable` columns (`đ`/`Đ` and Unicode combining marks folded, `LIKE` wildcards escaped, `q` capped at 100 characters).
- Record read, create, update, and delete endpoints (`_records/{resource}` and `_records/{resource}/{key}`) enforcing `query(user)` scoping (`404` outside scope) and policy checks (`403`) before input validation (`422`), with canonical key parsing and partial `PATCH` updates via `Sometimes<T>`. Relationship values must be records the user may list in the related resource, and a write that would move the record outside `query(user)` is rolled back with `403`.
- Transactional bulk delete (`POST {path}/_action/{resource}/bulk_delete` for 1–100 IDs) checking `query(user)` across the batch, applying per-record `can_delete`, and reporting exact deleted vs skipped counts.
- Remote relationship option lookup (`GET {path}/_options/{resource}/{field}`) for form fields and table filters, scoped by both the caller's permission and the target resource's `query(user)` and `can_view_any` (up to 50 choices).
- Integer money handling (`MoneyColumn`, `MoneyInput`) defaulting to `VND` (`min(0)` by default) with locale-aware formatting and VND input handling in the renderer.

#### Dashboard widgets

- `StatsWidget` and `Stat::number`, `Stat::money`, and `Stat::percent` builders computed asynchronously with `WidgetContext` (`user`, `timezone`), supporting percentage `.trend(..)` chips and explicit `.badge(..)` overrides.
- `TableWidget::<R>::latest(id, limit)` showing the latest 1–100 records through `R::query(user)` with declared columns, relationship titles, and a link to the resource list.
- Per-widget `can_view` authorization in both `_schema` and `GET {path}/_widgets/{id}`, plus isolated `500` error reporting via `laravel::report` so one failing widget does not break others or leak SQL details.

#### Console commands and code generation

- `tinoleaf:install [--path=/admin] [--lang=vi|en]` generating `src/admin/mod.rs`, `src/admin/resources/mod.rs`, `src/policies/admin.rs`, `src/policies/mod.rs`, `src/console/make_tinoleaf_user.rs`, and `tests/admin_panel.rs` without overwriting existing files, inspecting `User` with `syn` to derive safe `view_panel` and `login_guard` defaults.
- `make:tinoleaf-resource <Model> [--generate] [--lang=vi|en]` generating a `Resource` implementation, `CreateInput` / `UpdateInput` structs, and a deny-by-default policy where all five permissions return `false`, while automatically excluding keys, timestamps, secrets, privilege flags, financial balances, personal identifiers, and `#[serde(skip)]` fields.
- `make:tinoleaf-user` application console command (scaffolded by `tinoleaf:install` when `User` matches the starter model) to create an administrator interactively.

#### Embedded renderer (`tinoleaf-react`)

- React 19 + Tailwind CSS v4 single-page renderer built on Tino Design System v2 (`renderer/`) and embedded into `crates/tinoleaf-react` via `laravel::embed!("dist")`, verified in CI by `pnpm check:dist` and `scripts/check-tino-ui.mjs`.
- Vietnamese and English UI strings, sign-in and no-access screens, dashboard, data tables with chips/select/ternary filters and IME-safe search, create/edit forms with field-level `422` validation errors and VND money inputs (a create leaves out empty fields, an edit sends only changed ones), single and bulk delete confirmations, one retry of a read after a CSRF `token-mismatch` (writes are never resent automatically), a `_me` check before every write so a tab never writes as a user who signed in elsewhere, unsaved forms kept on `401`, and empty/loading/error states.

#### Documentation site

- `site/`: Home and ten Docs pages (installation, quickstart, panels, resources, forms, tables, actions, widgets, access, commands) in English at `/` and Vietnamese at `/vi/`, built to static files that run under a `'self'`-only CSP. Rust samples are read from `examples/shop` at build time, so a page asking for a missing `// docs:start <id>` fails the build. The site is not published yet.

#### Shop example application

- `examples/shop` sample bakery app on Laravel for Rust and SQLite with `Category`, `Product`, `Customer`, and `Order` resources, deterministic Vietnamese seed data, dashboard stats compared with the same days of the previous month, a latest orders widget, a waiting-orders count in the menu, `shop:demo-users` helper, and integration tests validating permissions, security headers, and `schema/v1` compliance.

### Known limitations

- `laravel-rust` is pinned to `>=0.3.0, <0.4` because pre-1.0 minor releases can introduce breaking API changes (`docs/quyet-dinh.md` §1).
- `tinoleaf` enables only the `database` feature of `laravel-rust` and cannot be compiled standalone without an application or test target enabling a database driver feature (`docs/quyet-dinh.md` §2).
- Accent-insensitive Vietnamese search is implemented only on SQLite in `0.1.0` via nested `replace()` calls around `lower()` (full table scan); other database drivers use mark-sensitive `contains` and log a warning at boot (`docs/quyet-dinh.md` §2, §9).
- Relationship columns (`belongs_to`) cannot be marked `sortable` or `searchable` in `0.1.0`, table `per_page` is restricted to `10`, `25`, `50`, or `100`, and form layouts are restricted to `1` or `2` columns (`docs/quyet-dinh.md` §7).
- At most one panel per user type is supported in `0.1.0` because panels are registered in the service container by user type (`docs/quyet-dinh.md` §8).
- Successful sign-ins reset the account-and-IP and account login counters but still count toward the per-IP limit (`20` attempts per `15` minutes) because `laravel-rust` `0.3.0` does not expose `Bucket::give_back`, and multi-process deployments must configure a shared cache store (`database` or `redis`) instead of `memory` (`docs/quyet-dinh.md` §8).
- `Auth::validate` rehashes outdated password hashes when a password matches, making a correct password check slightly slower even for users denied panel access, bounded by the account and IP rate limits (`docs/quyet-dinh.md` §8).
- At most one resource per model is permitted in a panel in `0.1.0` (`Panel::check` rejects a duplicate model) (`docs/quyet-dinh.md` §9).
- Dashboard widget queries are not cached in `0.1.0` and run on each dashboard load (`docs/quyet-dinh.md` §10).
- The generated `login_guard` rejects users with two-factor authentication enabled (`two_factor_secret` or `two_factor_confirmed_at`) because `0.1.0` has no two-factor sign-in step (`docs/quyet-dinh.md` §11).
- `make:tinoleaf-resource --generate` parses `src/models/<model>.rs` directly (with no database schema fallback if the file is missing), omits unsupported field types (such as enums, `usize`, or `Json`) and `owner_key` `exists` rules for manual review, uses basic English pluralization, and `tinoleaf:install` writes `make:tinoleaf-user` only when `User` matches the starter fields (`docs/quyet-dinh.md` §11).
- Aggregate columns over relationships (counts, sums, latest values) and computed columns are not available in `0.1.0` (`docs/quyet-dinh.md` §12).
- Accent-insensitive search folds Vietnamese letters only; integer amounts above 2^53 − 1 are not capped by inputs; the boot check of cache stores does not look inside `Failover` or `Custom` stores (`docs/quyet-dinh.md` §13).
