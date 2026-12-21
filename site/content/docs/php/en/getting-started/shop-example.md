---
title: Shop example
navTitle: Shop example
description: Explore php/examples/shop — a complete two-panel bakery app on Laravel 13 sharing schema v1 and deterministic seed data with Rust and Go.
order: 13
---

`php/examples/shop` is a complete bakery admin application on Laravel 13 and SQLite with two panels (`/admin` for store administration and `/warehouse` for kitchen and inventory). The PHP Shop emits the exact same JSON `schema/v1` and deterministic dataset as `examples/shop` (Rust) and `go/examples/shop` (Go).

> [!NOTE]
> Public online demos run the Rust (`/rust/admin`) and Go (`/go/admin`) editions. To try the PHP Shop interactively on your machine, start `php/examples/shop` with `php artisan serve` as shown below.

## Six resources in `/admin` and navigation structure {#six-resources}

`AdminPanelProvider` organizes six resources into two navigation groups plus a **Settings** cluster (`cluster('cai-dat', 'Cài đặt', Icon::Gear)`), alongside four dashboard widgets:

| Group / Cluster | Resource class | Slug | Highlights |
| --- | --- | --- | --- |
| `Bán hàng` | `OrderResource` | `orders` | 5-state `BadgeColumn`, chip `SelectFilter`, confirm/cancel custom actions, `HasManyRelation` order items, and `navigationBadge` |
| `Bán hàng` | `CustomerResource` | `customers` | `TextColumn` with `description('email')`, customer tiers (`vip`, `new`, `regular`), card `Radio`, and `HasManyRelation` orders |
| `Hàng hoá` | `ProductResource` | `products` | VND `MoneyColumn` and `MoneyInput`, 2-tab form, 2-level `Repeater` with server locks, image `FileUpload`, `BelongsToManyRelation` tags, CSV export/import, and soft deletes |
| `Hàng hoá` | `TagResource` | `tags` | Tag catalog with reciprocal `BelongsToManyRelation` |
| Cluster `Cài đặt` → `Hàng hoá` | `CategoryResource` | `categories` | Drag-and-drop `reorderable('sort_order')`, ASCII lowercase slug rule, and `409` delete guard while products exist |
| Cluster `Cài đặt` → `Cửa hàng` | `StaffResource` | `staff` | Staff accounts, roles, and instant session lock via `loginGuard` |

A second panel, `WarehousePanelProvider`, mounts at `/warehouse` with its own brand/chrome colors and hosts `StockResource` and `PreparingOrderResource`.

## Deterministic seed data and local run {#seed-data}

`php/examples/shop/database/seeders/` seeds the exact same Vietnamese dataset as Rust and Go (`6` categories, `60` products, `150` customers with `@example.vn` emails, `300` orders, and admin/warehouse/customer accounts):

```sh
cd php/examples/shop
composer install
php artisan migrate:fresh --seed
php artisan serve
```

Open `http://127.0.0.1:8000/admin` (or `/warehouse`) in your browser to explore both PHP panels locally.

## Dashboard metrics and charts {#dashboard-metrics}

`App\Tinoleaf\Admin\Widgets\DashboardWidgets` declares four widgets:

1. `numbers()` (`StatsWidget`) computes monthly revenue, orders, and new customers compared against the previous period in `Asia/Ho_Chi_Minh`, plus low-stock counts.
2. `revenueChart()` (`ChartWidget`) plots revenue across selectable ranges (`7d`, `30d`, `12m`).
3. `latestOrders()` and `pendingOrders()` (`TableWidget`) render scoped rows through `OrderResource::query($user)`.

## Run the PHPUnit suite {#run-tests}

```sh
vendor/bin/phpunit -c php/phpunit.xml
```

The test suite runs package unit tests under `php/tests/` (validating emitted JSON against `schema/v1/tinoleaf.schema.json` using `opis/json-schema`) as well as `php/examples/shop` feature tests.

:::cards
- widgets | Dashboard and widgets | How `StatsWidget`, `ChartWidget`, and `TableWidget` compute authorized metrics.
- testing | Testing | Write PHPUnit feature tests covering policies, row scoping, and JSON Schema validation.
:::
