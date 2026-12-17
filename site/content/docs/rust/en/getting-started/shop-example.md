---
title: Shop sample app
navTitle: Shop sample app
description: Explore examples/shop, the complete Laravel for Rust bakery application with four resources, dashboard widgets, seed data, and integration tests.
order: 13
---

`examples/shop` in the Tinoleaf repository is a complete bakery shop application built on Laravel for Rust `0.3` and SQLite. Every code snippet in the Rust documentation is extracted directly from `examples/shop` at build time, and the live demo at `/rust/admin` runs this exact binary.

## Resources and menu structure {#resources-in-shop}

The Shop panel groups four resources under two Vietnamese menu headings and attaches two dashboard widgets:

| Group | Resource | Slug | Highlights |
| --- | --- | --- | --- |
| `Bán hàng` | `OrderResource` | `orders` | Colored `BadgeColumn` for 5 statuses, chip `SelectFilter`, searchable customer relationship, and `navigation_badge` counting `new` orders |
| `Bán hàng` | `CustomerResource` | `customers` | `TextColumn` with `.description(Customer::email)`, tier badges (`vip`, `new`, `regular`), and `email`/`tel` inputs |
| `Hàng hoá` | `ProductResource` | `products` | VND `MoneyColumn` and `MoneyInput`, `NumberColumn` with `"cái"` suffix, `TernaryFilter`, and an `.aside()` pricing section |
| `Cài đặt` (`Hàng hoá`) | `CategoryResource` | `categories` | Inside the `cai-dat` menu cluster, drag-to-reorder enabled, ASCII slug validation, and a custom `delete` handler returning HTTP `409` if products still belong to the category |

## Deterministic seed data and demo users {#seed-and-demo-users}

The Shop seeder creates deterministic Vietnamese sample records in under a second on SQLite:

- `6` categories, `60` bakery products, `150` customers (`@example.vn` emails and masked phone numbers), and `300` orders (latest order `10482` placed 34 minutes before seeding).
- `shop:demo-users` (`examples/shop/src/console/demo_users.rs`) creates `admin@example.com` and `admin2@example.com` (admins of both panels), `kho@example.com` (kitchen staff who open only the Bếp & Kho panel at `/warehouse`, `src/warehouse/mod.rs`) plus `user@example.com` (a regular account refused by `AdminPolicy`), reading their password from `SHOP_ADMIN_PASSWORD` (minimum 12 characters). It runs only when `APP_ENV` is `local` or `testing`.

```sh
cargo run -p shop -- migrate:fresh --seed
SHOP_ADMIN_PASSWORD=tinoleaf-local-dev cargo run -p shop -- shop:demo-users
cargo run -p shop
```

## Dashboard metrics {#dashboard-metrics}

`examples/shop/src/admin/dashboard.rs` registers two widgets:

1. `StatsWidget::make("so-lieu")` showing monthly revenue (`new`, `ship`, and `paid` orders), order count, new customers—each compared against the **same days of the previous month** in `Asia/Ho_Chi_Minh`—plus products with stock below `10`.
2. `TableWidget::<OrderResource>::latest("don-moi", 5)` showing the 5 newest orders with customer titles and status badges.

## Running the Shop integration tests {#running-tests}

```sh
cargo test -p shop --locked
```

The test suite (`examples/shop/tests/`) verifies every endpoint as an administrator (`200`/`201`/`204`, validated against `schema/v1/tinoleaf.schema.json`), as a non-admin (`422` on `_login`, `403` when authenticated), and as a guest (`401`), along with security headers and trusted reverse-proxy IP handling.

:::cards
- widgets | Dashboards and widgets | See how `StatsWidget` and `TableWidget` compute scoped metrics.
- testing | Testing | Write schema-checked feature tests for your own resources.
:::
