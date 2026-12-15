---
title: Multiple panels in one application
navTitle: Multiple panels
description: Register several Go panels in one application, scope per-panel Access by role, use the Topbar panel switcher, handle startup checks, support multiple Authenticatable types, and scaffold with --panel.
order: 82
---

A single Laravel Go application can register multiple independent `*tinoleaf.Panel[U]` instances in one `tinoleaf.New(...)` call — either sharing the same `models.User` struct (for example `/admin` for store owners and `/warehouse` for kitchen and stock staff) or using separate `auth.Authenticatable` user structs (such as `models.AdminUser` and `models.PartnerUser`).

## Registering multiple panels {#registering-multiple-panels}

Pass every panel to `tinoleaf.New` in `laravel.Options.Packages`:

```go check="New,AnyPanel"
laravel.Options{
	Packages: []laravel.Package{
		tinoleaf.New(
			admin.Panel(),
			warehouse.Panel(),
		),
	},
}
```

Each panel owns its own `id`, URL `Path`, branding (`Brand`, `BrandColor`, `Logo`), navigation, resources, dashboard widgets, and per-panel rate-limit keys scoped by `panel.id`.

## Role-based `Access` checks {#role-based-access}

Declare separate `.Access(..)` and optional `.LoginGuard(..)` rules on each panel:

```go check="NewPanel,Path,Brand,BrandColor,Access,LoginGuard"
func AdminPanel() *tinoleaf.Panel[models.User] {
	return tinoleaf.NewPanel[models.User]("admin").
		Path("/admin").
		Brand("Leaf Bakery").
		Access(func(_ context.Context, u *models.User) error {
			return auth.Allow(u.IsAdmin)
		}).
		LoginGuard(func(u *models.User) bool { return !u.IsLocked })
}

func WarehousePanel() *tinoleaf.Panel[models.User] {
	return tinoleaf.NewPanel[models.User]("warehouse").
		Path("/warehouse").
		Brand("Kitchen & Warehouse").
		BrandColor("#1a40a0").
		Access(func(_ context.Context, u *models.User) error {
			return auth.Allow(u.IsAdmin || u.Role == "warehouse")
		}).
		LoginGuard(func(u *models.User) bool { return !u.IsLocked })
}
```

- When two panels share the same `models.User` type (same session guard), signing in on `/admin` and visiting `/warehouse` still passes through `/warehouse`'s own `Access` and `LoginGuard` middleware on every request.
- If a warehouse clerk requests `/admin/_me` or `/admin/_schema`, the server returns `403` (rendering the no-access screen) without signing them out of `/warehouse`.
- Signing out from any panel ends the shared session for that guard.

## Topbar panel switcher {#panel-switcher}

`GET {path}/_schema` includes the `panels` (`PanelLink[]`) field only when the application registers at least two panels **and** the signed-in user passes both `Access` and `LoginGuard` on at least **two panels** (with `current: true` on the active panel):

- **Restricted panels stay hidden:** a warehouse clerk who may only open `/warehouse` receives no `panels` field and never sees that `/admin` exists.
- **Rendered with `TopbarPicker`:** when `panels` contains two or more items, the renderer mounts `TopbarPicker` in `Topbar.left`; when absent, `Topbar.left` stays empty.
- **Full page reload on switch:** picking another panel calls `window.location.assign(path)` rather than SPA routing so the browser loads the destination panel's HTML shell, `data-boot`, brand colour, logo, and a clean React Query cache.

## Startup checks and boot errors {#boot-errors}

During `laravel.New`, `Package.Register` checks all registered panels before accepting traffic:

| Misconfiguration | Startup behaviour |
| --- | --- |
| Duplicate `panel.id` | Fails immediately: every panel must have a unique slug id (such as `"admin"` and `"warehouse"`). |
| Duplicate `panel.path` | Fails immediately: two panels cannot share the same URL prefix. |
| Nested paths | Fails immediately when one path is a segment prefix of another (for example `/admin` and `/admin/warehouse`). Mount panels side by side like `/admin` and `/warehouse` (`/admin` and `/administration` are distinct segments and allowed). |
| Path under `/vendor` | Fails immediately if `Path` is `/vendor` or starts with `/vendor/`, protecting static bundle routes under `/vendor/tinoleaf/`. |
| Invalid `BrandColor` | Fails immediately unless formatted as `#rrggbb` (six hexadecimal digits). |

## Multiple `Authenticatable` types {#multiple-authenticatable-types}

`tinoleaf.New(panels ...AnyPanel)` accepts panels backed by different `auth.Authenticatable` structs in the same application:

```go check="New,AnyPanel"
tinoleaf.New(
	admin.Panel(),   // *tinoleaf.Panel[models.AdminUser]
	partner.Panel(), // *tinoleaf.Panel[models.PartnerUser]
)
```

Each `auth.Authenticatable` struct uses its own framework guard and session. `_schema` lists only panels matching the signed-in user type `U`; panels belonging to another user type are never shown in the switcher.

## Scaffolding resources with `--panel` {#cli-panel-flag}

`make:tinoleaf-resource` accepts an optional `--panel=<slug>` flag (default `admin`):

```sh
go run . make:tinoleaf-resource StockMovement --generate --panel=warehouse
```

- Writes the resource file to `warehouse/resources/stock_movement.go` and prints the registration snippet for `warehouse/panel.go` together with `<module>/warehouse/resources`.
- Policies remain shared under `policies/stock_movement.go`; if a policy already exists from another panel, the command leaves it untouched.
- `--panel` must be a valid slug (`[a-z0-9-]`, up to 64 characters, not starting with `-`); invalid values exit with an error and write nothing.

:::cards
- panels | Panels | Review all `NewPanel` options, brand colour rules, and same-origin logos.
- panels/boot-checks | Boot checks | See every startup check `tinoleaf.New` performs during `laravel.New`.
- access | Access & security | Learn how panel `Access`, `LoginGuard`, and resource policies work together.
:::
