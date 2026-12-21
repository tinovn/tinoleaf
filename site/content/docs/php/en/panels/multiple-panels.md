---
title: Multiple panels
navTitle: Multiple panels
description: Register multiple PanelProvider classes in one Laravel app, isolate role-based access, use the Topbar panel switcher, separate auth guards, and scaffold with --panel.
order: 82
---

A single Laravel application can register multiple independent `Tinoleaf\PanelProvider` classes in `bootstrap/providers.php` — sharing one guard and `App\Models\User` model (for example `/admin` for store owners and `/warehouse` for kitchen staff) or isolating completely separate Laravel auth guards via `->authGuard('partner')`.

## Register multiple panels {#register-panels}

List each `PanelProvider` in `bootstrap/providers.php`:

```php file="bootstrap/providers.php" check="PanelProvider"
<?php

return [
    App\Providers\AppServiceProvider::class,
    App\Providers\AdminPanelProvider::class,
    App\Providers\WarehousePanelProvider::class,
];
```

Each panel maintains its own `id`, `path`, branding (`brand`, `brandColor`, `chromeColor`, `logo`), navigation, resources, widgets, and sign-in rate-limit bucket keyed by `panel.id`.

## Role-based `access` and per-panel `$policy` {#role-access}

Each `PanelProvider` declares its own `access(...)` and `loginGuard(...)`. When two panels manage the same Eloquent model (such as `Product` in `/admin` and `StockResource` in `/warehouse`), set `protected static ?string $policy = WarehouseStockPolicy::class;` on the second resource to enforce distinct permissions:

```php file="app/Providers/WarehousePanelProvider.php" check="PanelProvider,Panel"
<?php

declare(strict_types=1);

namespace App\Providers;

use App\Models\User;
use App\Tinoleaf\Warehouse\Resources\OrderQueueResource;
use App\Tinoleaf\Warehouse\Resources\StockResource;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;

final class WarehousePanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->id('warehouse')
            ->path('/warehouse')
            ->brand('Kitchen & Stock')
            ->brandColor('#0f766e')
            ->chromeColor('#134e4a')
            ->access(static fn (User $user): bool => (bool) $user->is_admin || $user->role === 'warehouse')
            ->loginGuard(static fn (User $user): bool => $user->email_verified_at !== null && ! $user->is_locked)
            ->resource(StockResource::class)
            ->resource(OrderQueueResource::class);
    }
}
```

- When two panels share the `web` guard, a signed-in user moving from `/admin` to `/warehouse` is still evaluated against `/warehouse`'s `access` and `loginGuard` on every request.
- If a warehouse user calls `/admin/_me` or `/admin/_schema`, the server returns `403` without ending their `/warehouse` session.
- Signing out from either panel clears the shared session for that guard.

## Top bar panel switcher {#panel-switcher}

`GET {path}/_schema` includes the `panels` (`PanelLink[]`) array only when the app registers at least 2 panels on the same guard **and** the current user passes both `access` and `loginGuard` for at least **2 panels** (the active panel carries `current: true`):

- **Zero leakage:** staff who only qualify for `/warehouse` never receive the `panels` array and cannot discover `/admin`.
- **`TopbarPicker` rendering:** when 2 or more panels are accessible, the renderer mounts `TopbarPicker` on the left of the top bar.
- **Full page navigation:** switching panels uses `window.location.assign(path)` so the browser reloads `data-boot`, branding, and clears cached queries cleanly.

## Boot-time validation rules {#boot-errors}

During `boot()`, `Tinoleaf::check()` checks the complete panel set before serving requests:

| Misconfiguration | Boot behavior |
| --- | --- |
| Duplicate `panel.id` | Fails immediately: every panel needs a distinct `id` (`admin`, `warehouse`). |
| Duplicate `panel.path` | Fails immediately: two panels cannot share a path. |
| Nested paths | Fails immediately when one path is a segment prefix of another (`/admin` and `/admin/warehouse`). Sibling paths like `/admin` and `/warehouse` (or `/admin` and `/administration`) are valid. |
| Path under `/vendor` | Fails immediately if `path` is `/vendor` or starts with `/vendor/` so static assets at `/vendor/tinoleaf/` never collide. |
| Invalid hex color | Fails immediately if `brandColor` or `chromeColor` is not `#rrggbb`. |

## Separate Laravel `authGuard` per panel {#separate-guards}

To back panels with separate user tables (such as `admin_users` and `partner_users`), define the guard in `config/auth.php` and attach `->authGuard('partner')` on that `PanelProvider`:

```php check="Panel"
$panel
    ->id('partner')
    ->path('/partner')
    ->authGuard('partner')
    ->access([PartnerPanelPolicy::class, 'viewPanel']);
```

Each guard keeps its own authentication session, and the panel switcher only lists panels sharing the active panel's guard.

## Generate resources for a panel with `--panel` {#panel-flag}

`make:tinoleaf-resource` accepts an optional `--panel=<slug>` flag (defaults to `admin`):

```sh
php artisan make:tinoleaf-resource StockMovement --generate --panel=warehouse
```

- Writes the resource under `app/Tinoleaf/Warehouse/Resources/StockMovementResource.php` and prints `->resource(StockMovementResource::class)` for `WarehousePanelProvider`.
- Generates `app/Policies/StockMovementPolicy.php` if it does not already exist; existing policy files are never overwritten.
- `--panel` must be a valid slug (`[a-z0-9-]`, up to 64 characters, not starting with `-`).

:::cards
- panels | Panels | Review all `Panel` methods, branding colors, and logos.
- panels/boot-checks | Boot checks | Full list of `Panel::check()` and `php artisan tinoleaf:check` checks.
- access | Users and access | How `access`, `loginGuard`, and Laravel Policies work together.
:::
