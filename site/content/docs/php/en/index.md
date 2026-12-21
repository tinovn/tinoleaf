---
title: Introduction
navTitle: Introduction
description: Admin panels for Laravel PHP (Laravel 13, PHP 8.4+), sharing Tinoleaf's JSON schema v1 contract and embedded React renderer.
order: 1
---

Tinoleaf for Laravel PHP (`tinovn/tinoleaf`) lets you declare resources, tables, forms, read-only infolists, policies, and dashboard widgets in strictly typed PHP (`declare(strict_types=1)`). Your Laravel 13 server emits the exact same JSON `schema/v1` and HTTP contract as the Rust and Go editions, and serves the same prebuilt React Tino Design System v2 renderer bundle from `/vendor/tinoleaf/` with no Node.js or Vite runtime in production.

:::demo

## Why Tinoleaf for Laravel PHP {#why-tinoleaf-php}

- **Vietnamese first, English included:** panels default to `Locale::Vi` and the `Asia/Ho_Chi_Minh` timezone, with `Locale::En` built in.
- **Integer VND money:** `MoneyColumn` and `MoneyInput` default to `VND` and exchange integer amounts in the smallest currency unit with zero floating-point drift.
- **Accent-insensitive Vietnamese search:** works across SQLite (`SqliteFold` automatically registers `tinoleaf_fold()` when `TinoleafServiceProvider` boots), PostgreSQL (`translate()`), and MySQL / MariaDB (`replace()`) for both NFC and NFD text while escaping `LIKE` wildcards.
- **Early boot checks and `tinoleaf:check`:** every builder uses `::make(...)` with fluent `camelCase` methods; `Panel::check()` validates policies, slugs, relationships, uploads, and widgets at `boot()` without touching the database, while `php artisan tinoleaf:check` verifies column names against live database tables.
- **Deny-by-default Laravel Policies:** a missing Policy class or missing method always denies (`false`); `tinoleaf:install` and `make:tinoleaf-resource` never overwrite existing files, skip sensitive columns, and generate policies returning `false` until you open them.
- **Prebuilt React bundle included:** `TinoleafServiceProvider` serves `php/dist/` through `AssetController` at `/vendor/tinoleaf/{file}`, so production needs no frontend build step.

## Support matrix for 0.2.13 {#support-matrix}

| Component | Supported in 0.2.13 | Verified with |
| --- | --- | --- |
| Laravel | `^13.0` (`laravel/framework`) | Orchestra Testbench 11 & `php/examples/shop` |
| PHP | `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | PHPUnit 13 + Larastan / PHPStan |
| SQLite | Full support with accent-insensitive Vietnamese search (`SqliteFold`) | Every CI run (`php/tests/` and `php/examples/shop`) |
| PostgreSQL | Full support with accent-insensitive Vietnamese search (`translate`) | Tested on PostgreSQL 16/18 |
| MySQL | Supported (MySQL / MariaDB) with accent-insensitive Vietnamese search | Tested on MySQL 8.4 |
| Panel languages | Vietnamese (`Locale::Vi`), English (`Locale::En`) | Both locales verified end-to-end |
| Browsers | Evergreen browsers with ES2022 modules | Shared React renderer and `schema/v1` contract with Rust and Go |

## Four steps to your first panel {#four-steps}

1. Install the public Composer package with `composer require tinovn/tinoleaf`.
2. Run `php artisan tinoleaf:install` to scaffold `AdminPanelProvider`, `AdminPanelPolicy`, and a starter test, then register the provider in `bootstrap/providers.php`.
3. Generate a resource from an Eloquent model with `php artisan make:tinoleaf-resource Product --generate` and open permissions in `app/Policies/ProductPolicy.php`.
4. Create an admin user with `php artisan make:tinoleaf-user`, start the server with `php artisan serve`, and open `/admin`.

:::cards
- getting-started/installation | Installation | Install the Composer package, register `AdminPanelProvider`, and initialize `/admin`.
- getting-started/quickstart | Quickstart | Scaffold, authorize, customize, and test a complete `ProductResource` in Laravel PHP.
- resources | Resources | Learn how `Tinoleaf\Resource` turns an Eloquent model into list, create, edit, and view pages.
- guides/databases-and-search | Databases and search | How `Tinoleaf\Search` and `SqliteFold` power accent-insensitive Vietnamese search across three databases.
:::
