---
title: Installation
navTitle: Installation
description: Add github.com/tinovn/tinoleaf/go to a Laravel Go application, register the package in bootstrap/app.go, and open /admin.
order: 11
---

> [!NOTE]
> Start from an application created with the Laravel Go `v0.3.0` starter kit, with SQLite, PostgreSQL, or MySQL configured and migrations applied.

## Live demo {#live-demo}

Try the live Shop demos before installing: both the Go and Rust servers emit identical `schema/v1` JSON and embed the same React renderer.

:::demo

## Requirements {#requirements}

| Dependency | Version | Notes |
| --- | --- | --- |
| Laravel Go | `go.laravel.com v0.3.0` | Includes `models.User` and a session guard; Tinoleaf brings its own panel sign-in screen |
| Go | `1.27` | Required for Go 1.27 generic methods (`Relationship`) and `encoding/json/v2` schema encoding |
| Database | SQLite, PostgreSQL, MySQL / MariaDB | Accent-insensitive Vietnamese search works on all three (`go/sqlitefold` accelerates SQLite; PostgreSQL uses `translate()`; MySQL uses `replace()`) |
| Browsers | ES2022 | Current Chrome, Edge, Firefox, and Safari |

## Install the Go module {#add-tinoleaf}

The repository `https://github.com/tinovn/tinoleaf` is public under the MIT license. Fetch the Go module at tag `go/v0.2.13`:

```sh
go get github.com/tinovn/tinoleaf/go@v0.2.13
```

The single module `github.com/tinovn/tinoleaf/go` includes the typed builders, HTTP handlers, `fold` and `sqlitefold` packages, console generators, and the prebuilt embedded React renderer (`go/dist`).

## Register the package {#register-the-provider}

In `bootstrap/app.go`, add `tinoleaf.New(...)` to `laravel.Options.Packages`. On the very first run—before `tinoleaf:install` writes `admin/panel.go`—pass `tinoleaf.New()` with no arguments so the console commands are registered, then update it to `tinoleaf.New(admin.Panel())`:

```go file="bootstrap/app.go" check="New"
import (
	tinoleaf "github.com/tinovn/tinoleaf/go"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"
)
```

{{go-snippet:provider-registration}}

Keep the blank import `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` when your application uses SQLite (`modernc.org/sqlite`). It registers the deterministic `tinoleaf_fold` SQL function for accent-insensitive Vietnamese search; without it, SQLite falls back to nested `replace()` calls with identical results at lower speed. On PostgreSQL and MySQL, register `postgres.Driver` or `mysql.Driver` in `laravel.Options.Drivers`—no `sqlitefold` import is needed.

## Scaffold the panel {#install-the-panel}

Run `tinoleaf:install` to write the panel, access policy, user command, and starter test:

```sh
go run . tinoleaf:install
```

The command creates files exclusively with `O_CREATE|O_EXCL` (never overwriting existing files):

- `admin/panel.go` and `admin/panel_test.go`
- `policies/admin.go`
- `commands/make_tinoleaf_user.go` (when `models.User` matches the starter fields)

Add `&commands.MakeTinoleafUser{}` to `commands.All` in `commands/commands.go` and replace `tinoleaf.New()` with `tinoleaf.New(admin.Panel())` in `bootstrap/app.go` as printed. Pass `--path=/custom` to change the URL prefix or `--lang=en` for English comments.

## Configure who may enter {#choose-who-may-enter}

The panel checks `Access` (`auth.Ability[models.User]`) and `LoginGuard` (`func(*models.User) bool`) both at sign-in and on every request. In `go/examples/shop`, administrators with a verified email address are allowed:

{{go-snippet:admin-policy}}

> [!WARNING]
> When `models.User` has no `IsAdmin bool` field, `tinoleaf:install` generates an empty `AdminEmails = []string{}` slice (if `EmailVerifiedAt *time.Time` exists) or denies everyone. Until you edit `policies/admin.go`, nobody can enter `/admin`.

## Create an admin user and run the server {#create-a-user-and-log-in}

```sh
go run . make:tinoleaf-user
go run . serve
```

`make:tinoleaf-user` asks for a name, an email address, and a password of at least 12 characters. Open `/admin` in your browser to sign in.

## Optional package migrations {#optional-migrations}

When enabling database notifications (`.DatabaseNotifications()`), two-step sign-in (`Profile.TwoFactor`), server-persisted table customization (`.TablePreferences()`), or saved filter shortcuts (`.SavedViews(..)`), register the built-in helpers in `database/migrations/migrations.go`: `tinoleaf.CreateNotificationsTable`, `tinoleaf.CreateTwoFactorTable`, `tinoleaf.CreateTablePreferencesTable` (table `tinoleaf_table_preferences`), and `tinoleaf.CreateSavedViewsTable` (table `tinoleaf_saved_views`).

## Idiomatic Go design notes {#go-design-notes}

- **Policies use `auth.Ability[U]`:** resource permissions match Laravel Go (`CanViewAny auth.Ability[U]`, per-record `func(*M) auth.Ability[U]`). Leaving `Query` or any of the five abilities `nil` stops `laravel.New` at boot.
- **Typed struct field pointers:** columns and inputs take pointers on the prototype struct (`&p.Name`, `&p.Price`) resolved via `db.Fields`, enforcing numeric, boolean, and temporal types at compile time.
- **Encrypted CSRF cookie:** Laravel Go encrypts `XSRF-TOKEN`; the embedded renderer copies it unchanged into `X-XSRF-TOKEN`, which `ValidateCSRFToken` verifies seamlessly.

:::cards
- getting-started/quickstart | Quickstart | Generate and customize your first `Products` resource in Go.
- guides/databases-and-search | Databases and search | Configure PostgreSQL or MySQL and index Vietnamese accent-insensitive search.
- panels/boot-checks | Boot checks | See every check `tinoleaf.New` performs at application startup.
:::
