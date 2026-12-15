---
title: Shop sample app
navTitle: Shop sample app
description: Explore go/examples/shop, the complete Laravel Go bakery application sharing schema v1, seed data, and end-to-end tests with the Rust Shop.
order: 13
---

`go/examples/shop` is the complete bakery shop application on Laravel Go `v0.3.0` and SQLite (`modernc.org/sqlite`). Every Go snippet in this documentation is extracted directly from `go/examples/shop` at build time, the live demo at `/go/admin` runs this static binary, and the renderer's Playwright suite passes unchanged against it (`E2E_SHOP=go`).

## Resources and menu structure {#resources-in-shop}

`admin/panel.go` groups four resources under two Vietnamese menu headings and attaches two dashboard widgets:

| Group | Constructor | Slug | Highlights |
| --- | --- | --- | --- |
| `Bán hàng` | `resources.Orders()` | `orders` | `NewBadgeColumn` for 5 order statuses, chip `NewSelectFilter`, searchable customer relationship, and `NavigationBadge` counting `new` orders |
| `Bán hàng` | `resources.Customers()` | `customers` | `NewTextColumn` with `.Description(&c.Email)`, tier badges (`vip`, `new`, `regular`), and `Email()`/`Tel()` inputs |
| `Hàng hoá` | `resources.Products()` | `products` | VND `NewMoneyColumn` and `NewMoneyInput`, `NewNumberColumn` with `"cái"` suffix, `NewTernaryFilter`, and an `.Aside()` pricing section |
| `Hàng hoá` | `resources.Categories()` | `categories` | ASCII slug rules and a custom `Delete` function returning `http.StatusConflict` (`409`) when products still use the category |

## Deterministic seed data and demo users {#seed-and-demo-users}

`database/seeders/` populates the exact same Vietnamese bakery dataset as the Rust Shop:

- `6` categories, `60` products, `150` customers (`@example.vn` emails and masked phone numbers), and `300` orders.
- `shop:demo-users` (`go/examples/shop/commands/demo_users.go`) creates `admin@example.com`, `admin2@example.com` (admins of both panels), `kho@example.com` (kitchen staff who open only the Bếp & Kho panel at `/warehouse`, `warehouse/panel.go`), and `user@example.com` (refused by `policies.ViewPanel`), reading their password from `SHOP_ADMIN_PASSWORD` (minimum 12 characters). It runs only when `APP_ENV` is `local` or `testing`.

```sh
go run . migrate:fresh --seed
SHOP_ADMIN_PASSWORD=tinoleaf-local-dev go run . shop:demo-users
go run . serve
```

## Dashboard metrics {#dashboard-metrics}

`go/examples/shop/admin/dashboard.go` declares two widgets:

1. `Numbers(orders, customers, products)` (`NewStatsWidget[models.User]("so-lieu")`) comparing this month's revenue, orders, and new customers against the **same days of last month** in `Asia/Ho_Chi_Minh`, plus low-stock products (`stock < 10`).
2. `LatestOrders(orders)` (`NewTableWidget("don-moi", orders, 5, ...)`) listing the 5 newest orders.

## Running the Go test suite {#running-tests}

```sh
go test -count=1 ./...
```

Run `go test -count=1 ./...` inside `go/` for package unit tests and inside `go/examples/shop/` for feature tests (`tests/feature/admin_access_test.go`, `admin_crud_test.go`, `admin_dashboard_test.go`, `trusted_proxy_test.go`), which validate every response against `schema/v1/tinoleaf.schema.json` using `schematest.Assert`.

:::cards
- widgets | Dashboards and widgets | See how `NewStatsWidget` and `NewTableWidget` compute scoped metrics.
- testing | Testing | Write JSON Schema-verified feature tests in Go.
:::
