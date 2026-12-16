---
title: Introduction
navTitle: Introduction
description: Typed admin panels for Laravel Go, sharing the language-neutral JSON schema v1 and embedded React renderer of Tinoleaf.
order: 1
---

Tinoleaf for [Laravel Go](https://go.laravel.com) (`github.com/tinovn/tinoleaf/go`) lets you declare resources, tables, forms, policies, and dashboard widgets in typed Go. The server emits the exact same `schema/v1` JSON and HTTP contract as the Rust edition and embeds the identical Tino Design System v2 React bundle (`go/dist`).

:::demo

## Why Tinoleaf for Go {#why-tinoleaf-go}

- **Vietnamese first, English included:** panels default to `tinoleaf.Vi` and `Asia/Ho_Chi_Minh`, with `tinoleaf.En` built in.
- **Integer VND money:** `NewMoneyColumn` and `NewMoneyInput` accept only integer fields, default to `VND`, and exchange minor-unit amounts without floating-point rounding.
- **Accent-insensitive Vietnamese search:** works automatically on SQLite (with `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` registering `tinoleaf_fold`), PostgreSQL, and MySQL / MariaDB across NFC and NFD text while escaping `LIKE` wildcards.
- **Compile-time generics and boot checks:** builders resolve struct field pointers (`&p.Name`) via `db.Fields` with Go 1.27 generic constraints, and `tinoleaf.New` verifies policies, slugs, relationships, and widget IDs at startup.
- **Deny-by-default generators:** `tinoleaf:install` and `make:tinoleaf-resource` never overwrite files, omit sensitive fields, and generate `auth.Allow(false)` policies until you edit them.
- **Static single binary:** `go:embed dist` packages the renderer inside your Go binary (`CGO_ENABLED=0` compatible), requiring no Node.js runtime on servers.

## Support matrix in go/v0.2.0 {#support-matrix}

| Requirement | Supported in go/v0.2.0 | Verification |
| --- | --- | --- |
| Laravel Go | `go.laravel.com v0.3.0` | Tested on `v0.3.0` |
| Go | `1.27` | Tested on `1.27.1` (uses Go 1.27 generic methods) |
| SQLite | Supported with accent-insensitive Vietnamese search (`go/sqlitefold` or `replace()`) | Tested on every CI run (`go/` and `go/examples/shop`) |
| PostgreSQL | Supported with accent-insensitive Vietnamese search (`translate`) | Tested on PostgreSQL 18 via `TINOLEAF_TEST_DATABASE_URL` (`go/` and `go/examples/shop`) |
| MySQL | Supported (MySQL / MariaDB) with accent-insensitive Vietnamese search | Tested on MySQL 8.4 via `TINOLEAF_TEST_DATABASE_URL` (`go/` and `go/examples/shop`) |
| Panel languages | Vietnamese (`tinoleaf.Vi`), English (`tinoleaf.En`) | Both tested end-to-end |
| Browsers | Evergreen browsers with ES2022 modules | Passes the shared renderer Playwright suite (`E2E_SHOP=go`) |

## How a panel fits together {#how-it-fits-together}

1. Add the public Go module with `go get github.com/tinovn/tinoleaf/go@go/v0.2.0`.
2. Register `tinoleaf.New(...)` in `bootstrap/app.go` (plus `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` on SQLite) and run `go run . tinoleaf:install`.
3. Generate resources from your models with `go run . make:tinoleaf-resource Product --generate` and edit `policies/`.
4. Create an administrator with `go run . make:tinoleaf-user` and open `/admin`.

:::cards
- getting-started/installation | Installation | Add the Go module, register the package in `bootstrap/app.go`, and scaffold `/admin`.
- getting-started/quickstart | Quickstart | Build, authorize, and test a complete Products resource in Go.
- resources | Resources | Understand how `tinoleaf.Resource[M, U]` powers list, create, and edit pages.
- tables/sqlitefold | SQLite accent folding | Learn how `go/sqlitefold` and `go/fold` normalize Vietnamese search queries.
:::
