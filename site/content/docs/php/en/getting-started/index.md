---
title: Getting started
navTitle: Overview
sectionTitle: Getting started
description: Go from a fresh Laravel 13 application to a working admin panel with Laravel Policies, Eloquent resources, tables, forms, and PHPUnit tests.
order: 10
---

Tinoleaf installs as a standard Composer package (`tinovn/tinoleaf`) inside a Laravel 13 (PHP 8.4+) application. Your application owns database connections, Eloquent models, migrations, session guards, and Policy classes; `TinoleafServiceProvider` is auto-discovered by Laravel and registers panel routes, Artisan generators, and the prebuilt React renderer under `/vendor/tinoleaf/`.

:::demo

## Prerequisites {#prerequisites}

| Tool or package | Version | Role |
| --- | --- | --- |
| Laravel (`laravel/framework`) | `^13.0` | Eloquent ORM, session auth, `Gate`/Policy, CSRF protection, `Validator`, and `RateLimiter` |
| PHP | `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | `declare(strict_types=1)`, magic-byte upload inspection, Unicode folding, and SQLite UDF registration |
| Database | SQLite, PostgreSQL, or MySQL / MariaDB | Accent-insensitive Vietnamese search on all three (`SqliteFold` registers `tinoleaf_fold()` on SQLite) |
| Cache store | `database` or `redis` | Stores sign-in and 2FA rate-limit counters across PHP-FPM workers (`null` is rejected at boot) |

## Setup path {#setup-path}

1. **Install the package and scaffold `/admin`:** run `composer require tinovn/tinoleaf`, run `php artisan tinoleaf:install`, and register `AdminPanelProvider` in `bootstrap/providers.php`.
2. **Generate your first resource:** run `php artisan make:tinoleaf-resource Product --generate` to inspect `App\Models\Product` and scaffold `ProductResource` plus `ProductPolicy`.
3. **Open permissions explicitly:** edit the five required methods (`viewAny`, `view`, `create`, `update`, `delete`) in `app/Policies/ProductPolicy.php` (generated policies return `false`).
4. **Verify with PHPUnit:** exercise `/admin/_rows/products` and `/admin/_records/products` using `$this->actingAs($admin)->getJson(...)` and `postJson(...)`.

:::cards
- getting-started/installation | Installation | Install via Composer, register `AdminPanelProvider`, and open `/admin`.
- getting-started/quickstart | Quickstart | Generate, customize, authorize, and test `ProductResource`.
- getting-started/shop-example | Shop example | Explore the two-panel bakery app in `php/examples/shop`.
:::
