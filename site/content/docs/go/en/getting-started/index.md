---
title: Getting started
navTitle: Overview
sectionTitle: Getting started
description: Go from a fresh Laravel Go application to a working, authorized admin panel with resources, forms, tables, and integration tests.
order: 10
---

Tinoleaf installs as a native `laravel.Package` inside a Laravel Go `v0.3.0` application. Your application keeps control of its database drivers, models, migrations, session middleware, and `auth.Ability` policies while `github.com/tinovn/tinoleaf/go` serves the panel routes, console generators, and embedded React renderer.

:::demo

## What you need before starting {#prerequisites}

| Tool or module | Version | Role |
| --- | --- | --- |
| `go.laravel.com` | `v0.3.0` | ORM models, session authentication, CSRF protection, request validation, and GCRA rate limiting |
| Go toolchain | `1.27+` | Required for Go 1.27 generic methods such as `Relationship` and `go/format` code generation |
| Database drivers | `sqlite`, `postgres`, or `mysql` | All three support accent-insensitive Vietnamese search (`go/sqlitefold` accelerates SQLite) |
| Cache store | `database` or `redis` | Required in multi-process deployments for login rate-limit counters (`discard` stops boot) |

## Setup path {#setup-path}

1. **Install the module and scaffold `/admin`:** add `github.com/tinovn/tinoleaf/go@go/v0.2.10`, register `tinoleaf.New(...)` in `bootstrap/app.go`, and run `go run . tinoleaf:install`.
2. **Generate your first resource:** run `go run . make:tinoleaf-resource Product --generate` to inspect `models/product.go` and generate `admin/resources/product.go` plus `policies/product.go`.
3. **Open explicit permissions:** edit the generated `auth.Ability[models.User]` functions (which return `auth.Allow(false)` by default).
4. **Verify with feature tests:** exercise `/admin/_rows/products` and `/admin/_records/products` with `tests.New(t)` and `ActingAs`.

:::cards
- getting-started/installation | Installation | Add the Go module, register the package, and scaffold `/admin`.
- getting-started/quickstart | Quickstart | Generate, customize, authorize, and test a `Products` resource in Go.
- getting-started/shop-example | Shop sample app | Explore the two-panel bakery application in `go/examples/shop`.
:::
