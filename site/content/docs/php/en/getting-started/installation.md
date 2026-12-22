---
title: Installation
navTitle: Installation
description: Install tinovn/tinoleaf via Composer into a Laravel 13 application, register AdminPanelProvider, configure panel access, and open /admin.
order: 11
---

> [!NOTE]
> Start from a Laravel 13 application (PHP 8.4+) with SQLite, PostgreSQL, or MySQL configured and your `users` table migrated.

## Try the live demos or run PHP locally {#live-demos}

Rust, Go, and PHP all emit the exact same JSON `schema/v1` contract and share the same React renderer. Explore the two public demos below to see the interface in action, or run the PHP Shop app locally with `cd php/examples/shop && php artisan serve`.

:::demo

## System requirements {#requirements}

| Component | Version | Notes |
| --- | --- | --- |
| Laravel | `^13.0` | Uses your existing `App\Models\User`, session guard, and `Gate`; Tinoleaf serves a built-in sign-in screen per panel |
| PHP | `^8.4` | Requires `ext-fileinfo`, `ext-intl`, `ext-mbstring`, and `ext-pdo` (`pdo_sqlite`, `pdo_pgsql`, or `pdo_mysql`) |
| Database | SQLite, PostgreSQL, MySQL / MariaDB | Accent-insensitive Vietnamese search works automatically (`SqliteFold` on SQLite; `translate()` on PostgreSQL; `replace()` on MySQL) |
| Browsers | ES2022 | Current Chrome, Edge, Firefox, and Safari |

## Install the Composer package {#install-package}

The repository `https://github.com/tinovn/tinoleaf` is public under the MIT license. If Composer reports that the package could not be found (the package is pending publication on Packagist), run first:

```sh
composer config repositories.tinoleaf vcs https://github.com/tinovn/tinoleaf
```

Then install the package with Composer:

```sh
composer require tinovn/tinoleaf
```

The single `tinovn/tinoleaf` package includes all PHP builders (`Tinoleaf\`), HTTP controllers and security middleware, `Tinoleaf\Search\`, Artisan generators, TOTP QR code generation (`bacon/bacon-qr-code`), and the prebuilt React renderer bundle (`php/dist/`).

Laravel auto-discovers `Tinoleaf\TinoleafServiceProvider` via `extra.laravel.providers` in `composer.json`. The provider listens for SQLite connections through `SqliteFold::listen(...)` and mounts the static renderer assets at `/vendor/tinoleaf/{file}`.

## Scaffold the panel {#scaffold-panel}

Run `php artisan tinoleaf:install` to create your `PanelProvider`, panel access policy, and starter feature test:

```sh
php artisan tinoleaf:install
```

The command never overwrites existing files and scaffolds:

- `app/Providers/AdminPanelProvider.php`
- `app/Policies/AdminPanelPolicy.php`
- `tests/Feature/AdminPanelTest.php`

Register `AdminPanelProvider::class` in `bootstrap/providers.php` as printed by the command:

{{php-snippet:provider-registration}}

Pass `--path=/custom-path` to change the URL prefix or `--lang=en` to generate English comments and labels.

```php file="app/Providers/AdminPanelProvider.php" check="PanelProvider,Panel,Locale,Profile"
<?php

declare(strict_types=1);

namespace App\Providers;

use App\Policies\AdminPanelPolicy;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Profile;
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
            ->profile(Profile::make()->twoFactor('Shop')->sessions())
            ->access([AdminPanelPolicy::class, 'viewPanel'])
            ->loginGuard([AdminPanelPolicy::class, 'loginGuard']);
    }
}
```

## Choose who may enter the panel {#panel-access}

The panel checks `access(...)` and `loginGuard(...)` during sign-in (`POST /admin/_login`, `_login/2fa`) and on **every** subsequent request through `PanelAccess`. In `php/examples/shop`, only verified, unlocked administrators are allowed in:

{{php-snippet:admin-policy}}

> [!WARNING]
> If your `users` table does not have an `is_admin` column, `tinoleaf:install` generates `viewPanel()` returning `false`. Nobody can sign in to `/admin` until you edit `app/Policies/AdminPanelPolicy.php`.

## Create an admin user and run the app {#create-user}

```sh
php artisan make:tinoleaf-user
php artisan serve
```

`make:tinoleaf-user` prompts for name, email, and a password of at least 12 characters (hashed with `Hash::make()`). Open `/admin` in your browser to sign in.

## Optional package migrations {#optional-migrations}

The `tinovn/tinoleaf` package auto-registers migrations for `tinoleaf_two_factor`, `tinoleaf_notifications`, `tinoleaf_table_preferences` (used when `$panel->tablePreferences()` is enabled), and `tinoleaf_saved_views` (used when `$panel->savedViews(..)` is enabled) via `TinoleafMigrations`; run `php artisan migrate` to create them.

## Laravel PHP design choices {#php-design}

- **Deny-by-default Laravel Policies:** every resource resolves a standard Laravel Policy (`<Model>Policy` or an explicit `protected static ?string $policy = ...;`). Missing Policy classes or any missing method among `viewAny`, `view`, `create`, `update`, `delete` stops the app during `Panel::check()`.
- **Two-tier column validation:** builders take column names as strings (`TextColumn::make('name')`, `MoneyInput::make('price')`); structural and relationship mistakes fail during `Panel::check()` at `boot()` (no DB needed), and mismatches against real table columns are caught by `php artisan tinoleaf:check`.
- **Native Laravel 13 primitives:** Eloquent `Builder`, `Validator`, `RateLimiter`, `Storage`, Laravel's encrypted `XSRF-TOKEN` cookie, and standard web session guards work out of the box.

:::cards
- getting-started/quickstart | Quickstart | Generate and customize your first `ProductResource` in PHP.
- guides/databases-and-search | Databases and search | Configure SQLite, PostgreSQL, MySQL, and accent-insensitive Vietnamese search.
- panels/boot-checks | Boot checks | Review every rule enforced by `Panel::check()` and `php artisan tinoleaf:check`.
:::
