---
title: Multiple panels in one application
navTitle: Multiple panels
description: Register several Rust panels in one application, scope per-panel access by role, use the Topbar panel switcher, handle boot checks, support multiple Authenticatable types, and scaffold with --panel.
order: 82
---

A single Laravel for Rust application can register multiple independent `Panel` instances on one `TinoleafServiceProvider` — either sharing the same `User` model (for example `/admin` for store owners and `/warehouse` for kitchen and stock staff) or using separate `Authenticatable` user models (such as `AdminUser` and `PartnerUser`).

## Registering multiple panels {#registering-multiple-panels}

Chain `.panel(..)` calls on `TinoleafServiceProvider`:

```rust check="TinoleafServiceProvider,React,new,panel"
providers.add(
    TinoleafServiceProvider::<React>::new()
        .panel(crate::admin::panel)
        .panel(crate::warehouse::panel),
);
```

Each panel owns its own `id`, URL `path`, branding (`brand`, `brand_color`, `chrome_color`, `logo_url`), navigation, resources, dashboard widgets, and per-panel `rate_limit` keys scoped by `panel.id`.

## Role-based `access` checks {#role-based-access}

Declare separate `.access(..)` and optional `.login_guard(..)` rules on each panel:

```rust check="Panel,make,path,brand,brand_color,access,login_guard"
pub fn admin_panel() -> Panel<User> {
    Panel::make("admin")
        .path("/admin")
        .brand("Leaf Bakery")
        .access(|user| user.role == "admin")
        .login_guard(|user| !user.is_locked)
}

pub fn warehouse_panel() -> Panel<User> {
    Panel::make("warehouse")
        .path("/warehouse")
        .brand("Kitchen & Warehouse")
        .brand_color("#1a40a0")
        .access(|user| matches!(user.role.as_str(), "admin" | "warehouse"))
        .login_guard(|user| !user.is_locked)
}
```

- When two panels share the same `User` type (same session guard), signing in on `/admin` and visiting `/warehouse` still passes through `/warehouse`'s own `access` and `login_guard` middleware on every request.
- If a warehouse clerk requests `/admin/_me` or `/admin/_schema`, the server returns `403` (rendering the no-access screen) without signing them out of `/warehouse`.
- Signing out from any panel ends the shared session for that guard.

## Topbar panel switcher {#panel-switcher}

`GET {path}/_schema` includes the `panels` (`PanelLink[]`) field only when the application registers at least two panels **and** the signed-in user passes both `access` and `login_guard` on at least **two panels** (with `current: true` on the active panel):

- **Restricted panels stay hidden:** a warehouse clerk who may only open `/warehouse` receives no `panels` field and never sees that `/admin` exists.
- **Rendered with `TopbarPicker`:** when `panels` contains two or more items, the renderer mounts `TopbarPicker` in `Topbar.left`; when absent, `Topbar.left` stays empty.
- **Full page reload on switch:** picking another panel calls `window.location.assign(path)` rather than SPA routing so the browser loads the destination panel's HTML shell, `data-boot`, brand colour, logo, and a clean React Query cache.

## Startup checks and boot errors {#boot-errors}

At boot, `Panel::check` and `TinoleafServiceProvider::boot` reject conflicting panel declarations before serving requests:

| Misconfiguration | Boot behaviour |
| --- | --- |
| Duplicate `panel.id` | Fails at boot: every panel must have a unique slug id (such as `"admin"` and `"warehouse"`). |
| Duplicate `panel.path` | Rejected by the router when building the application routes. |
| Nested paths | Fails at boot when one path is a segment prefix of another (for example `/admin` and `/admin/warehouse`). Place panels side by side like `/admin` and `/warehouse` (`/admin` and `/administration` are distinct segments and allowed). |
| Path under `/vendor` | Fails at boot if `path` is `/vendor` or starts with `/vendor/`, protecting static bundle routes under `/vendor/tinoleaf/`. |
| Invalid `brand_color` / `chrome_color` | Fails at boot unless formatted as `#rrggbb` (six hexadecimal digits). |

## Multiple `Authenticatable` types {#multiple-authenticatable-types}

One `TinoleafServiceProvider` can also host panels with different `Authenticatable` user models:

```rust check="TinoleafServiceProvider,React,new,panel"
providers.add(
    TinoleafServiceProvider::<React>::new()
        .panel(crate::admin::panel)   // Panel<AdminUser>
        .panel(crate::partner::panel), // Panel<PartnerUser>
);
```

Each `Authenticatable` model uses its own framework auth guard and session. `_schema` lists only panels matching the signed-in user type `U`; panels belonging to another user type are never included in the picker.

## Scaffolding resources with `--panel` {#cli-panel-flag}

`make:tinoleaf-resource` accepts an optional `--panel=<slug>` flag (default `admin`):

```sh
cargo run -- make:tinoleaf-resource StockMovement --generate --panel=warehouse
```

- Writes the resource file to `src/warehouse/resources/stock_movement.rs` and prints the exact module lines for `src/warehouse/resources/mod.rs` and `src/warehouse/mod.rs`.
- Hyphenated slugs map to valid Rust module folders (`--panel=back-office` writes to `src/back_office/resources/...`).
- Policies stay shared under `src/policies/stock_movement.rs`; if a policy already exists from another panel, the command leaves it untouched.
- `--panel` must be a valid slug (`[a-z0-9-]`, up to 64 characters, not starting with `-`); invalid values exit with an error and write nothing.

:::cards
- panels | Panels | Review all `Panel` options, brand colour rules, and same-origin logos.
- panels/boot-checks | Boot checks | See every check enforced before the application starts listening.
- access | Access & security | Learn how panel `access`, `login_guard`, and resource policies work together.
:::
