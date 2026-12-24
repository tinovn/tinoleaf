# Tinoleaf

Tinoleaf is an admin panel for [Laravel](https://laravel.com) (PHP), [Laravel for Rust](https://laravel.com/rust), and [Laravel Go](https://go.laravel.com). You declare resources, tables, forms, infolists, actions, custom pages, and dashboard widgets in PHP, Rust, or Go. The server serves schema JSON v1 (`1.21`) together with only the records and fields your policies allow, and an embedded React renderer draws the interface with Tino Design System v2.

## Why Tinoleaf

- **Vietnamese first, English included:** panels default to Vietnamese (`Locale::Vi` in PHP and Rust, `tinoleaf.Vi` in Go) and the `Asia/Ho_Chi_Minh` time zone, with English (`Locale::En` / `tinoleaf.En`) built in.
- **VND money:** `MoneyColumn` and `MoneyInput` default to `VND` and exchange integer amounts in the smallest currency unit, formatted by the renderer.
- **Accent-insensitive search:** search on SQLite, PostgreSQL, and MySQL / MariaDB matches Vietnamese text regardless of diacritics, `đ`/`Đ`, Unicode composition (NFC/NFD), or letter case while escaping `LIKE` wildcards.
- **Tino Design System v2:** the prebuilt React renderer bundle is shipped inside each edition (`php/dist` served from `/vendor/tinoleaf/` in PHP without `vendor:publish`, `tinoleaf-react` via `laravel::embed!("dist")` in Rust, and `go/dist` in Go), requiring no Node runtime in production.
- **Checked at boot:** Rust (`TextColumn::make(Product::name)`) and Go (`NewTextColumn(&p.Name)`) check column types at compile time; PHP (`TextColumn::make('name')`) checks structure, relationships, policies, uploads, and widgets at boot with `Panel::check()` and checks real database columns with `php artisan tinoleaf:check`.
- **Deny-by-default code generators:** `tinoleaf:install` and `make:tinoleaf-resource` never overwrite existing files, omit sensitive model fields, and generate policies where all resource permissions return `false` until edited.
- **Language-neutral schema v1:** `schema/v1/tinoleaf.schema.json` and [`schema/v1/http-contract.md`](schema/v1/http-contract.md) do not depend on one language; the Laravel PHP (`php/`, Composer package `tinovn/tinoleaf`), Rust (`crates/tinoleaf`), and Laravel Go (`go/`) editions emit the exact same JSON and share the embedded renderer byte for byte.

## Status

Version `0.4.5` (schema v1 `1.25`). The source repository is public under the MIT license.

- **Laravel PHP** (`php/`, Composer package `tinovn/tinoleaf`, tag `v0.4.5`): requires Laravel `^13.0` and PHP `^8.4`. Same features as Go; most of the server side added since `0.4.0` is in the Rust version only. Same schema v1 (`1.25`), same HTTP contract, byte-identical renderer bundle (`php/dist`), and the renderer's end-to-end suite passes unchanged against [`php/examples/shop`](php/examples/shop) (`E2E_SHOP=php`). No public PHP demo is hosted on `tinoleaf.tino.page`; run `php/examples/shop` locally instead.
- **Laravel for Rust** (`crates/tinoleaf` and `crates/tinoleaf-react`, tag `v0.4.5`): installed via git and not published on crates.io yet.
- **Laravel Go** (`go/`, module `github.com/tinovn/tinoleaf/go`, tag `go/v0.4.5`): same scope as PHP, same schema v1 (`1.25`), same HTTP contract, and byte-identical `go/dist`. See [`go/README.md`](go/README.md).

Try it in the browser: [`tinoleaf.tino.page/demo`](https://tinoleaf.tino.page/demo) has 12 sample industries with the real renderer and no server ([`demo/`](demo/README.md)).

New in `0.4.5`, in all three versions: `Breakpoint::Xl` leaves a column out of a table below 1280 px, for tables that are too wide on a laptop.

New in `0.4.4`: in the Rust version, `Table::try_search_using` lets a table say that its search is not ready, with a button to try again, instead of "No results". In all three versions, a list that fails to load no longer keeps the total and the ticked rows of the answer before it.

New in `0.4.3`: a text column can keep a minimum width, so the second line under a name is not cut, and a record in the trash can only be read until it is restored, in all three versions. In the Rust version, `Panel::flush_tabs()` gives every page of a group of tabs the same bar, which keeps its place from page to page.

New in `0.4.2`: every table and record page has a calmer look, with one toolbar row on phones and inside a group of page tabs, text columns that shrink before the table scrolls, and links to other sites, in all three versions. In the Rust version, a record page can have a header with an icon, a status and key facts, tabs for its relations, blocks about another record, and React components of your own as tabs; columns can carry a note, a second line from a linked record, and months; and a component can put its buttons at the end of the row of page tabs.

New in `0.4.0`, in the Rust version: your own React components on custom pages and record pages, pages shown as tabs under one menu item, a home page per user, colors for menu counts, sign-in checked by another service, and extra content sources in the security policy. It runs on `laravel-rust` `0.5`. The renderer can also be built into your own bundle. PHP and Go get the new schema types and the same renderer.

New in `0.3.3` across PHP, Rust, and Go: business numbers above a list, a quick-view drawer, and safer forms (a warning before unsaved input is lost, a save bar that follows long forms, save and add another, choice buttons, character counters).

New in `0.3.2` across PHP, Rust, and Go: a side-by-side warning when two people edit the same record, Vietnamese business data (money in words, tax code / citizen ID / phone checks, masked personal data, lunar dates), ring charts with a table view and CSV download, and trend lines on stat cards.

New in `0.3.1` across PHP, Rust, and Go: panel appearance (`appearance`) with eight colour palettes, self-hosted Vietnamese-ready fonts, corner styles, light / dark / system mode, and an optional per-browser Appearance drawer.

New in `0.3.0` across PHP, Rust, and Go: custom pages (`CustomPage` with widget, table, and form blocks), dashboard period selector with previous-period comparison, sorting and accent-insensitive search on `belongs_to` columns, date-range filters and sentence-style advanced filters, customizable tables with per-user preferences, inline cell editing, table shortcuts (preset tabs with async badge counts and personal/team-shared saved views), forgot/reset password, and column summaries with an instant client-side selection summary bar.

## Support matrix

| | Supported in 0.4.5 | Tested |
|---|---|---|
| `laravel/framework` (PHP) | `^13.0` | `13.48.0` (`ci-php`: package tests and `php/examples/shop`) |
| PHP | `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | PHP `>= 8.4` (`ci-php`) |
| `laravel-rust` | `>= 0.5.0, < 0.6` | `0.5.0` |
| Rust | `>= 1.99`, edition 2024 | `1.99.1` |
| Laravel Go | `go.laravel.com v0.3.0` (Go 1.27) | `v0.3.0` (Go `1.27.1`) |
| SQLite | yes, with accent-insensitive Vietnamese search (`SqliteFold` in PHP, `go/sqlitefold` in Go, nested `replace()` in Rust) | every CI run (`ci-php`, `ci-rust`, `ci-go`) |
| PostgreSQL | yes, with accent-insensitive Vietnamese search (`translate`) | every CI run on PostgreSQL 18 (`ci-php` `php-db`; `ci-db` for Rust and Go) |
| MySQL | yes (MySQL / MariaDB), with accent-insensitive Vietnamese search | every CI run on MySQL 8.4 (`ci-php` `php-db`; `ci-db` for Rust and Go) |
| Browsers | evergreen browsers with ES2022 modules | Chromium in the renderer end-to-end tests (`E2E_SHOP=php\|rust\|go`) |
| Panel languages | Vietnamese (default), English | both |
| Money | VND by default; any ISO 4217 currency stored as an integer in its smallest unit | VND |

## Getting started

### Laravel PHP

Requirements: Laravel `^13.0`, PHP `^8.4` with `ext-fileinfo`, `ext-intl`, `ext-mbstring`, and `ext-pdo`.

1. Install the Composer package. Laravel auto-discovers `Tinoleaf\TinoleafServiceProvider`, mounts the prebuilt renderer assets at `/vendor/tinoleaf/{file}` (no `vendor:publish` needed), and registers `SqliteFold` for SQLite connections. If Composer reports that the package could not be found (the package is pending publication on Packagist), run first:

   ```sh
   composer config repositories.tinoleaf vcs https://github.com/tinovn/tinoleaf
   ```

   Then install the package:

   ```sh
   composer require tinovn/tinoleaf
   ```

2. Scaffold the panel provider (`app/Providers/AdminPanelProvider.php`), access policy (`app/Policies/AdminPanelPolicy.php`), and starter feature test (`tests/Feature/AdminPanelTest.php`), then add `App\Providers\AdminPanelProvider::class` to `bootstrap/providers.php` as printed by the command:

   ```sh
   php artisan tinoleaf:install
   ```

3. Generate a resource and its deny-by-default Laravel Policy from an Eloquent model, add `->resource(ProductResource::class)` to `AdminPanelProvider`, and edit `app/Policies/ProductPolicy.php` (every generated method returns `false` until edited):

   ```sh
   php artisan make:tinoleaf-resource Product --generate
   ```

4. Check panel configuration and database columns, create an admin user, run the application, and open `/admin`:

   ```sh
   php artisan tinoleaf:check
   php artisan make:tinoleaf-user
   php artisan serve
   ```

### Laravel for Rust

1. Add `tinoleaf` and `tinoleaf-react` as git dependencies in `Cargo.toml`. `tinoleaf` enables only the `database` feature of `laravel-rust`; your application chooses the database driver feature on `laravel-rust` (`database-sqlite`, `database-postgres`, or `database-mysql`; see [`docs/quyet-dinh.md`](docs/quyet-dinh.md)):

   ```toml
   [dependencies]
   tinoleaf = { git = "https://github.com/tinovn/tinoleaf", tag = "v0.4.5" }
   tinoleaf-react = { git = "https://github.com/tinovn/tinoleaf", tag = "v0.4.5" }
   ```

2. Register `TinoleafServiceProvider` in `src/app.rs` (omit `.panel(crate::admin::panel)` on the first run before step 3 creates `src/admin/mod.rs`, then add it as printed by `tinoleaf:install`):

   ```rust
   use tinoleaf::TinoleafServiceProvider;
   use tinoleaf_react::React;
   ```

   ```rust
           .with_providers(|providers| {
               providers.add(TinoleafServiceProvider::<React>::new().panel(crate::admin::panel));
           })
   ```

3. Scaffold the panel, admin policy, `make:tinoleaf-user` command, and panel test, then add the module lines printed by the command to `src/lib.rs`, `src/console/mod.rs`, and `src/app.rs`:

   ```sh
   cargo run -- tinoleaf:install
   ```

4. Generate a resource and its policy from a model, register the printed module and `.resource::<resources::ProductResource>()` lines, and edit `src/policies/product.rs` (every generated permission returns `false` until edited):

   ```sh
   cargo run -- make:tinoleaf-resource Product --generate
   ```

5. Create an admin user, run the application, and open `/admin`:

   ```sh
   cargo run -- make:tinoleaf-user
   cargo run
   ```

### Laravel Go

Install the Go module from tag `go/v0.4.5`, register `tinoleaf.New(admin.Panel())` in `bootstrap/app.go`, and scaffold the panel and resources (see [`go/README.md`](go/README.md) for the complete guide):

```sh
go get github.com/tinovn/tinoleaf/go@v0.4.5
go run . tinoleaf:install
go run . make:tinoleaf-resource Product --generate
```

## Example

### Laravel PHP

Panel declaration excerpt from [`php/examples/shop/app/Providers/AdminPanelProvider.php`](php/examples/shop/app/Providers/AdminPanelProvider.php):

```php
<?php

declare(strict_types=1);

namespace App\Providers;

use App\Policies\AdminPanelPolicy;
use App\Tinoleaf\Admin\Resources\CategoryResource;
use App\Tinoleaf\Admin\Resources\CustomerResource;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use App\Tinoleaf\Admin\Widgets\DashboardWidgets;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;

final class AdminPanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->id('admin')
            ->path('/admin')
            ->brand('Shop')
            ->locale(Locale::Vi)
            ->access([AdminPanelPolicy::class, 'viewPanel'])
            ->loginGuard([AdminPanelPolicy::class, 'loginGuard'])
            ->navigationGroup('Bán hàng')
            ->resource(OrderResource::class)
            ->resource(CustomerResource::class)
            ->navigationGroup('Hàng hoá')
            ->resource(ProductResource::class)
            ->cluster('cai-dat', 'Cài đặt', Icon::Gear)
            ->clusterSection('Hàng hoá')
            ->resource(CategoryResource::class)
            ->widgets([
                DashboardWidgets::numbers(),
                DashboardWidgets::latestOrders(),
            ]);
    }
}
```

Product resource excerpt from [`php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php`](php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php):

```php
<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Resources;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;

final class ProductResource extends Resource
{
    protected static string $model = Product::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    public static function query(Authenticatable $user): Builder
    {
        return Product::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(
                TextColumn::make('name')
                    ->label('Sản phẩm')
                    ->searchable()
                    ->sortable(),
            )
            ->column(
                TextColumn::make('sku')
                    ->label('SKU')
                    ->mono()
                    ->searchable()
                    ->sortable()
                    ->hideBelow(Breakpoint::Md),
            )
            ->column(
                TextColumn::make('category_id')
                    ->label('Danh mục')
                    ->relationship(Category::class, 'name')
                    ->hideBelow(Breakpoint::Md),
            )
            ->column(MoneyColumn::make('price')->label('Giá')->sortable())
            ->defaultSort('name', SortDirection::Asc)
            ->editAction()
            ->deleteAction()
            ->bulkDeleteAction();
    }
}
```

See [`php/examples/shop`](php/examples/shop) for the complete two-panel Laravel 13 bakery sample application (`/admin` and `/warehouse`).

### Laravel for Rust

Panel declaration from [`examples/shop/src/admin/mod.rs`](examples/shop/src/admin/mod.rs):

```rust
pub fn panel() -> Panel<User> {
    Panel::make("admin")
        .path("/admin")
        .brand("Shop")
        .locale(Locale::Vi)
        .access(AdminPolicy::view_panel)
        .login_guard(AdminPolicy::login_guard)
        .navigation_group("Bán hàng")
        .resource::<resources::OrderResource>()
        .resource::<resources::CustomerResource>()
        .navigation_group("Hàng hoá")
        .resource::<resources::ProductResource>()
        .resource::<resources::CategoryResource>()
        .widget(dashboard::numbers())
        .widget(dashboard::latest_orders())
}
```

Product table excerpt from [`examples/shop/src/admin/resources/product.rs`](examples/shop/src/admin/resources/product.rs):

```rust
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(
                TextColumn::make(Product::name)
                    .label("Sản phẩm")
                    .searchable()
                    .sortable(),
            )
            .column(
                TextColumn::make(Product::sku)
                    .label("SKU")
                    .mono()
                    .searchable()
                    .sortable()
                    .hide_below(Breakpoint::Md),
            )
            .column(
                TextColumn::make(Product::category_id)
                    .label("Danh mục")
                    .relationship(Category::name)
                    .hide_below(Breakpoint::Md),
            )
            .column(MoneyColumn::make(Product::price).label("Giá").sortable())
            // ...
    }
```

See [`examples/shop`](examples/shop) (Rust) and [`go/examples/shop`](go/examples/shop) (Go) for the matching two-panel sample applications (`/admin` and `/warehouse`), including custom actions, view pages and infolists, array fields, tabbed form layouts, soft deletes, relation managers, CSV export and import, global search, file uploads, database notifications, profile with two-step sign-in, sessions, and password reset, chart/stats/table widgets with dashboard period comparison, custom pages, date-range and advanced filters, customizable tables, inline cell editing, shortcuts tabs and saved views, column summaries, and integration tests.

## Security

Tinoleaf denies by default and keeps every decision on the server; the renderer only draws what it receives.

- **Permissions.** Every resource implements five checks (`viewAny`, `view`, `create`, `update`, `delete` in Laravel PHP Policies; `can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete` in Rust; `CanViewAny`..`CanDelete` in Go) with no permissive default; restore and force-delete default to `false`; every custom action declares `canRun` / `can_run` and CSV export/import declares its own check. Generated policies return `false` until edited. The panel itself is gated by `access` and `loginGuard` / `login_guard` on every request, so locking an account immediately stops its open sessions.
- **Row scoping.** `query(user)` is applied to every read and write, including lookups by key (`404` outside the scope), soft-delete trash operations, custom and bulk actions, relation managers, CSV export, global search, table widgets, relationship titles, and option lists (through the target resource's `query(user)` and `viewAny` / `can_view_any`). Permission is checked before data is read or input is validated (`403` before `422`). A write may only point a relationship at a record the user may list in the related resource, and must leave the record inside `query(user)`; otherwise nothing is written.
- **What leaves the server.** Rows and infolists contain only declared columns/entries plus `_can` flags; writes accept only declared form fields validated through Laravel `Validator` rules (PHP) or typed `CreateInput` / `UpdateInput` structs (Rust/Go), so undeclared fields cannot be mass-assigned. File uploads verify magic bytes, refuse SVG/HTML/scripts, store staged and final files under random names, and serve `_files` with `nosniff` and a `sandbox` policy only to users who may view the record. Errors never carry SQL: a failing widget returns a generic `500` and is reported through `report()` / `laravel::report`.
- **Sign-in and profile.** `POST _login` takes an attempt from an IP limit (20 per 15 minutes, IPv6 by `/64`), an account-and-IP limit (5 per 15 minutes, NFKD accent- and width-normalized), and a wide account limit (50 per hour from any IP) before checking the password, checks `access` and `loginGuard` / `login_guard` before keeping a session, answers every failure with the same `422`, and rotates the session id on success. In Rust, a browser the account has signed in from before carries an encrypted cookie and is counted by itself (10 wrong passwords per 15 minutes) instead of by account, so no one else can use its attempts up. Optional TOTP two-step sign-in (`_login/2fa`) encrypts secrets with `APP_KEY` (or a custom `TotpSecretCipher`), hashes recovery codes, and limits code guesses to 5 per 5 minutes. Counters live in the app's default cache: use a shared store (`database`, `redis`) when the app runs several processes.
- **Requests.** Sort, filter, and search names must be declared on the table; values are always bound; `LIKE` wildcards are escaped; `q` is capped at 100 characters, bulk actions at 100 ids, `per_page` at 10/25/50/100, global search at 60/min, and CSV export/import at 10/min with formula-cell neutralization. CSRF uses the framework's middleware (in PHP, `PanelMiddleware` maps `TokenMismatchException` under the panel path to `403` with `X-CSRF-Error: token-mismatch`).
- **Headers.** Every response under the panel path, including framework errors, carries a `self`-only Content-Security-Policy with `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, and `Cache-Control: no-store`.

The full request rules are in [`schema/v1/http-contract.md`](schema/v1/http-contract.md); accepted limitations are listed in [`CHANGELOG.md`](CHANGELOG.md). Report a vulnerability privately to the maintainers, not in a public issue.

## Repository layout

| Path | Description |
|---|---|
| `php` (`composer.json` at root) | The Laravel PHP package (`tinovn/tinoleaf`, namespace `Tinoleaf\`): schema v1 types, builders, `Resource` and `PanelProvider`, HTTP controllers and middleware, multi-dialect Vietnamese search (`SqliteFold`, PostgreSQL `translate`, MySQL `replace`), Artisan commands, PHPUnit tests, and the prebuilt renderer bundle (`php/dist`). |
| `php/examples/shop` | The two-panel bakery application on Laravel 13 (`/admin` and `/warehouse`), used by the renderer's end-to-end suite with `E2E_SHOP=php`. |
| `crates/tinoleaf` | Core Rust crate: schema v1 types, typed builders (tables, forms, infolists, actions, relation managers, widgets), `Resource` trait, service provider, HTTP endpoints, multi-dialect Vietnamese search, uploads, notifications, profile/2FA, and console generators. |
| `crates/tinoleaf-react` | Rust crate embedding the prebuilt React renderer bundle (`dist/`) via `laravel::embed!("dist")`. |
| `schema/v1` | Language-neutral contract: `tinoleaf.schema.json`, JSON fixtures, generated TypeScript types (`types.gen.ts`), `http-contract.md`, and `CHANGELOG.md`. |
| `renderer` | React 19, Vite, and Tailwind CSS v4 frontend built with Tino Design System v2 that renders schema v1 responses. |
| `site` | Documentation site workspace package (`@tinoleaf/site`), covering PHP, Rust, and Go in English and Vietnamese. |
| `examples/shop` | Sample two-panel bakery application on Laravel for Rust (`/admin` and `/warehouse`, SQLite default plus PostgreSQL/MySQL `.env` templates) with six admin resources, two warehouse resources, policies, dashboard widgets, seed data, and integration tests. |
| `go` | The Laravel Go version (module `github.com/tinovn/tinoleaf/go`): builders, HTTP endpoints, `fold`/`sqlitefold`, console generators, and the embedded renderer bundle (`go/dist`). |
| `go/examples/shop` | The same two-panel bakery application on Laravel Go, used by the renderer's end-to-end suite with `E2E_SHOP=go`. |
| `docs` | Architecture overview ([`docs/kien-truc.md`](docs/kien-truc.md)), engineering decisions, scope trade-offs, and accepted limitations ([`docs/quyet-dinh.md`](docs/quyet-dinh.md)). |
| `scripts` | Build, bundle check, design-system guard, e2e runner, and ecosystem watch scripts (`build-embed.mjs`, `check-dist.mjs`, `check-tino-ui.mjs`, `e2e.sh`, `watch-ecosystem.sh`). |

## Development

Requirements: PHP `^8.4` + Composer (for the PHP edition), Rust `>= 1.99` (`rust-toolchain.toml` pins `1.99.1`) + `laravel-rust` `>= 0.5.0, < 0.6` (for Rust), Go `1.27` (for Go), Node 26, and `pnpm` 11. Note that `cargo build -p tinoleaf` does not compile by itself because `tinoleaf` leaves the database driver feature to the application; run Cargo checks across `--workspace`.

PHP CI checks (`.github/workflows/ci-php.yml`: `php` runs on SQLite; `php-db` runs PHPUnit again on PostgreSQL 18 and MySQL 8.4):

```sh
composer validate --strict --no-check-publish
composer install --no-progress
vendor/bin/pint --test php
vendor/bin/phpstan analyse -c php/phpstan.neon --no-progress --memory-limit=1G
vendor/bin/phpunit -c php/phpunit.xml
(cd php/examples/shop && composer install --no-progress && php artisan test)
diff -r php/dist crates/tinoleaf-react/dist
```

Running the PHP suite against PostgreSQL 18 or MySQL 8.4, or running the renderer Playwright suite against the PHP Shop example:

```sh
TINOLEAF_TEST_DATABASE_URL="postgres://postgres@127.0.0.1:5432/tinoleaf_test" \
  vendor/bin/phpunit -c php/phpunit.xml
TINOLEAF_TEST_DATABASE_URL="mysql://root@127.0.0.1:3306/tinoleaf_test" \
  vendor/bin/phpunit -c php/phpunit.xml
E2E_SHOP=php bash scripts/e2e.sh
```

Browser checks (`.github/workflows/ci-e2e.yml`: the whole Playwright suite against the Rust Shop example, on every pull request to `main`, so also before each release):

```sh
pnpm -C renderer exec playwright install chromium
bash scripts/e2e.sh
```

Rust CI checks (`.github/workflows/ci-rust.yml` on SQLite; `.github/workflows/ci-db.yml` runs the crate and Shop tests again on PostgreSQL 18 and MySQL 8.4, each job on its own throwaway servers from `scripts/ci-services.sh`):

```sh
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
```

Running the Rust suites against PostgreSQL 18 or MySQL 8.4:

```sh
TINOLEAF_TEST_DATABASE_URL="postgres://postgres@127.0.0.1:5432/tinoleaf_test" \
  cargo test -p tinoleaf --locked
TINOLEAF_TEST_DATABASE_URL="mysql://root@127.0.0.1:3306/tinoleaf_test" \
  cargo test -p tinoleaf --locked
```

Pass `-p shop` to run the `examples/shop` suite against the same database URL (and optionally `TINOLEAF_TEST_DB_CONNECTION=pgsql|mysql`). See [`go/README.md`](go/README.md) for Go test commands.

Regenerate TypeScript types from `schema/v1/tinoleaf.schema.json`:

```sh
pnpm install
pnpm schema:types
```

Renderer and embedded bundle scripts (`package.json` and `renderer/package.json`):

```sh
pnpm -C renderer lint
pnpm -C renderer typecheck
pnpm -C renderer test
pnpm check:dist
pnpm build:embed
```

## Roadmap

The following items are outside `0.4.5`:

- **Databases and search:** `simple_paginate`; accent folding beyond Vietnamese letters.
- **Tables, forms, and widgets:** widget query caching; per-row relationship aggregate columns (`withCount`, `withSum`) and computed columns.
- **Under consideration, no date:** multi-tenancy (`{path}/{tenant}/...`), real-time collaboration (WebSocket / SSE), third-party plugin packaging, public REST / GraphQL API generation, built-in AI assistant. These are ideas, not commitments.
- **Framework and release:** known-device login cookie or account-unlock command; publishing the Rust crates on crates.io.

## Tiếng Việt

Tinoleaf là khu quản trị cho [Laravel](https://laravel.com) (PHP), [Laravel for Rust](https://laravel.com/rust) và [Laravel Go](https://go.laravel.com), nơi lập trình viên khai báo tài nguyên, bảng dữ liệu, biểu mẫu, trang Xem (Infolist), thao tác tuỳ chỉnh, trang tuỳ biến, quan hệ và ô thống kê bằng mã PHP, Rust hoặc Go.
Máy chủ trả về lược đồ JSON v1 (`1.21`) kèm đúng phần dữ liệu mà chính sách phân quyền cho phép; bộ hiển thị React dùng chung vẽ giao diện theo Tino Design System v2.
Điểm cốt lõi: ưu tiên tiếng Việt (có sẵn tiếng Anh), tiền VND, tìm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL / MariaDB (kể cả cột quan hệ `belongs_to`), kiểm tra cấu hình ngay khi khởi động (`Panel::check`), lệnh sinh mã mặc định từ chối mọi quyền, và lược đồ v1 trung lập ngôn ngữ: cả ba bản Laravel PHP (`php/`, gói Composer `tinovn/tinoleaf`, thẻ `v0.4.5`), Rust (`crates/tinoleaf`, thẻ `v0.4.5`) và Laravel Go (`go/`, thẻ `go/v0.4.5`) phát cùng JSON và dùng chung bộ hiển thị từng byte một.
Trạng thái hiện tại: phiên bản `0.4.5` (bản Rust thêm component React của riêng ứng dụng, trang dạng thẻ, trang chủ theo người dùng, màu cho số đếm ở menu, đăng nhập qua dịch vụ khác và chạy trên `laravel-rust` `0.5`; cả ba bản có số liệu phía trên danh sách, ngăn xem nhanh, cảnh báo khi rời trang chưa lưu, lưu và tạo tiếp, cảnh báo khi hai người cùng sửa một bản ghi, tiền bằng chữ, kiểm mã số thuế / căn cước / số điện thoại, che dữ liệu cá nhân, ngày âm lịch, biểu đồ tròn, bộ màu giao diện, phông chữ, kiểu góc và ngăn Giao diện cho người dùng tự chọn, trang tuỳ biến, bộ chọn kỳ Tổng quan, sắp xếp/tìm theo cột quan hệ, lọc khoảng ngày và câu điều kiện nâng cao, tuỳ chỉnh bảng, sửa trực tiếp trong ô, dải lối tắt có số đếm và góc nhìn đã lưu, quên mật khẩu, thanh tổng theo lựa chọn), mã nguồn mở theo giấy phép MIT trên GitHub; bản PHP không dựng trang demo công khai trên `tinoleaf.tino.page` (chạy thử cục bộ với `php/examples/shop`); hai crate Rust cài qua git và chưa phát hành trên crates.io.

Bốn bước bắt đầu với Laravel PHP (Laravel `^13.0`, PHP `^8.4`):
1. Nếu Composer báo không tìm thấy gói (gói đang chờ lên Packagist), chạy trước:
   ```sh
   composer config repositories.tinoleaf vcs https://github.com/tinovn/tinoleaf
   ```
   Sau đó cài gói `composer require tinovn/tinoleaf` (`TinoleafServiceProvider` tự khám phá, phục vụ tài nguyên renderer tại `/vendor/tinoleaf/` mà không cần `vendor:publish`).
2. Chạy `php artisan tinoleaf:install` rồi thêm `App\Providers\AdminPanelProvider::class` vào `bootstrap/providers.php`.
3. Chạy `php artisan make:tinoleaf-resource Product --generate`, đăng ký resource trong `AdminPanelProvider` và mở quyền trong `app/Policies/ProductPolicy.php` (mặc định từ chối tất cả).
4. Chạy `php artisan tinoleaf:check`, tạo tài khoản bằng `php artisan make:tinoleaf-user`, khởi động `php artisan serve` và mở `/admin`.

Năm bước bắt đầu với Laravel for Rust:
1. Thêm `tinoleaf` và `tinoleaf-react` làm phụ thuộc git (thẻ `v0.4.5`) trong `Cargo.toml`; ứng dụng tự chọn tính năng trình điều khiển cơ sở dữ liệu (`database-sqlite`, `database-postgres` hoặc `database-mysql`) trên `laravel-rust`.
2. Đăng ký `TinoleafServiceProvider::<React>` trong `src/app.rs`.
3. Chạy `cargo run -- tinoleaf:install` để tạo khung khu quản trị và dán các dòng khai báo mô-đun mà lệnh in ra.
4. Chạy `cargo run -- make:tinoleaf-resource Product --generate`, đăng ký tài nguyên vào khu quản trị và mở quyền trong `src/policies/product.rs` (mặc định từ chối tất cả).
5. Chạy `cargo run -- make:tinoleaf-user` để tạo tài khoản quản trị, khởi động ứng dụng và mở `/admin`.

Với Laravel Go, cài `go get github.com/tinovn/tinoleaf/go@v0.4.5` và xem hướng dẫn chi tiết tại [`go/README.md`](go/README.md).

## License

MIT. See [LICENSE](LICENSE).
