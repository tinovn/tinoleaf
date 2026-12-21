---
title: Panels
navTitle: Overview
sectionTitle: Panels
description: Configure URL path, brand name, brand and chrome colors, same-origin logo, locale, timezone, navigation groups, clusters, resources, and widgets on a PHP Panel.
order: 80
---

Each subclass of `Tinoleaf\PanelProvider` defines a complete admin area mounted at a URL prefix (such as `/admin`). Implement `panel(Panel $panel): Panel` and register the provider in `bootstrap/providers.php`.

```php file="app/Providers/AdminPanelProvider.php" check="PanelProvider,Panel,Locale,LoginHero,ContextPicker,Profile,Icon"
<?php

declare(strict_types=1);

namespace App\Providers;

use App\Models\User;
use App\Policies\AdminPanelPolicy;
use App\Tinoleaf\Admin\Resources\CategoryResource;
use App\Tinoleaf\Admin\Resources\CustomerResource;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use App\Tinoleaf\Admin\Resources\StaffResource;
use App\Tinoleaf\Admin\Resources\TagResource;
use App\Tinoleaf\Admin\Widgets\DashboardWidgets;
use Tinoleaf\ContextPicker;
use Tinoleaf\LoginHero;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Profile;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;

final class AdminPanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->id('admin')
            ->path('/admin')
            ->brand('Shop')
            ->locale(Locale::Vi)
            ->staffArea()
            ->compactTopbar()
            ->loginHero(
                LoginHero::make('/login-hero.svg')
                    ->label('Store workspace')
                    ->title('Manage orders and catalog in one place.')
                    ->text('Track revenue, stock levels, and pending orders across every store.'),
            )
            ->contextPicker(ContextPicker::make('Working store', '/shop/working-store'))
            ->userRoles(static fn (User $user): string => StaffResource::roleLabel($user->role))
            ->databaseNotifications()
            ->globalSearchPlaceholder('Search orders, products, customers')
            ->profile(Profile::make()->twoFactor('Shop')->sessions())
            ->access([AdminPanelPolicy::class, 'viewPanel'])
            ->loginGuard([AdminPanelPolicy::class, 'loginGuard'])
            ->navigationGroup('Sales')
            ->resource(OrderResource::class)
            ->resource(CustomerResource::class)
            ->navigationGroup('Catalog')
            ->resource(ProductResource::class)
            ->resource(TagResource::class)
            ->cluster('settings', 'Settings', Icon::Gear)
            ->clusterSection('Catalog')
            ->resource(CategoryResource::class)
            ->clusterSection('Store')
            ->resource(StaffResource::class)
            ->widgets([
                DashboardWidgets::numbers(),
                DashboardWidgets::revenueChart(),
                DashboardWidgets::latestOrders(),
                DashboardWidgets::pendingOrders(),
            ]);
    }
}
```

## All `Panel` builder methods {#panel-options}

| Method | Default | Purpose |
| --- | --- | --- |
| `Panel::make(string $id)` / `->id($id)` | — | Unique panel ID and default path `"/$id"` |
| `->path('/admin')` | `"/$id"` | URL prefix serving the HTML shell and all JSON endpoints |
| `->assetPrefix('/app')` | `''` | Optional prefix prepended to `/vendor/tinoleaf/` URLs behind a reverse proxy |
| `->authGuard('web')` | Default app guard | Laravel auth guard used for authentication and sessions on this panel |
| `->brand('Shop')` | `$id` | Brand label in the sidebar header, sign-in page, and browser `<title>` |
| `->logo('/logo.svg')` | `''` (Tinoleaf leaf) | Same-origin logo image replacing the leaf in the sidebar, sign-in header, and sign-in illustration (unless `loginScene()` or `loginHero()` is set) |
| `->loginScene()` | Off | Keeps the 3D leaf illustration (tinted by `chromeColor`) on the sign-in screen even when `logo()` is set |
| `->loginHero(LoginHero::make(..))` | `null` | Replaces the sign-in illustration with a same-origin image plus optional `label()`, `title()`, and `text()` (mutually exclusive with `loginScene()`) |
| `->compactTopbar()` | Off | Moves theme toggle, language switch, and `environmentLabel` from the top bar into the account menu at every viewport width |
| `->contextPicker(ContextPicker::make(..))` | `null` | Adds a `TopbarPicker` on the left of the top bar wired to a same-origin `GET`/`PUT` endpoint |
| `->brandColor('#1a40a0')` | `''` (Tino green) | `#rrggbb` accent color for primary buttons, active nav items, and brand ink, auto-adjusted to WCAG AA contrast in light and dark mode |
| `->chromeColor('#0f2a6e')` | `''` (default chrome) | `#rrggbb` chrome color for sidebar, top bar, and sign-in illustration, independent from `brandColor` |
| `->locale(Locale::Vi)` | `Locale::Vi` | Default UI and server-message locale (`Locale::Vi` or `Locale::En`) |
| `->timezone('...')` | `'Asia/Ho_Chi_Minh'` | IANA timezone for displayed timestamps and `WidgetContext::$timezone` |
| `->access($callback)` | Required | `Closure` or `[PolicyClass::class, 'method']` controlling panel entry |
| `->loginGuard($callback)` | `null` (`true`) | Checked at sign-in and on every request to block locked or unverified accounts immediately |
| `->staffArea()` | Off | Marks an internal operations panel (shows the staff indicator in the top bar) |
| `->environmentLabel('Staging')` | `''` | Environment chip (`1..40` chars) in the top bar (or account menu under `compactTopbar()`) |
| `->userRoles($callback)` | `null` | Role string shown under the signed-in user name in the account menu |
| `->profile(Profile::make())` | Off | Enables profile management, password change, TOTP 2FA, and active session revocation |
| `->databaseNotifications()` | Off | Enables the notification bell backed by `tinoleaf_notifications` (`->notificationsPollSeconds(30..300)`) |
| `->demoLogin($label, $email, $password)` | Off | Adds quick-fill demo account buttons on sign-in (up to 5; for demo environments only) |
| `->navigationGroup('...')` | Ungrouped | Opens a labeled sidebar navigation group (closes any open cluster) |
| `->cluster($slug, $label, $icon)` | — | Groups following resources behind one sidebar item with an inner sub-menu |
| `->clusterSection('...')` | Untitled | Opens a titled section inside the currently open cluster |
| `->resource(ProductResource::class)` / `->resources([...])` | — | Registers one or more `Tinoleaf\Resource` classes in sidebar order |
| `->widget($w)` / `->widgets([...])` | — | Adds `StatsWidget`, `ChartWidget`, or `TableWidget` to the dashboard |
| `->globalSearchPlaceholder('...')` | Locale default | Placeholder text for the `⌘K` global search input in the top bar |

## Brand color, chrome color, and logo {#brand-chrome-logo}

Each panel can carry its own brand color, chrome color, and logo without touching CSS or rebuilding the frontend:

```php file="app/Providers/WarehousePanelProvider.php" check="Panel,BrandColor,ChromeColor,Logo,LoginScene"
return $panel
    ->id('warehouse')
    ->path('/warehouse')
    ->brand('Kitchen & Stock')
    ->brandColor('#0f766e')
    ->chromeColor('#134e4a')
    ->logo('/images/warehouse-logo.svg')
    ->loginScene()
    ->access([WarehousePanelPolicy::class, 'viewPanel']);
```

- **Brand color (`->brandColor('#rrggbb')`):** validated at `boot()` by `Panel::check()`. The renderer applies CSS custom properties via CSSOM (no `<style>` tag, CSP-safe) and enforces **WCAG 2.1 AA (≥ 4.5:1)** contrast in both light and dark themes.
- **Chrome color (`->chromeColor('#rrggbb')`):** independent of `brandColor`; tints the sidebar, top bar, and sign-in illustration with ≥ 4.5:1 text contrast in both themes.
- **Same-origin logo (`->logo('/...')`):** must be same-origin (`img-src 'self' data:`). Replaces the leaf in the sidebar, sign-in header, and by default the sign-in illustration (unless `->loginScene()` or `->loginHero(...)` is set).

## Compact top bar and context picker {#topbar-and-context}

```php check="Panel,CompactTopbar,LoginHero,ContextPicker"
$panel
    ->compactTopbar()
    ->loginHero(
        LoginHero::make('/images/login-hero.svg')
            ->label('Operations workspace')
            ->title('Manage every store from one place.')
            ->text('Dashboard metrics and tables scope to the selected store.'),
    )
    ->contextPicker(ContextPicker::make('Working store', '/admin-api/working-store'));
```

- **`->compactTopbar()`:** moves theme, language, and `environmentLabel` into `AccountMenu` so the top bar stays clean alongside a context picker and global search.
- **`->contextPicker(ContextPicker::make($label, $endpoint))`:** wire two JSON Laravel routes on the `web` middleware group returning `Tinoleaf\Schema\ContextChoices` and `Tinoleaf\Schema\ContextOption`:
  - `GET {$endpoint}` returns `200` `ContextChoices` (`value`, `all_label`, `options` up to 500 entries). The picker stays hidden unless at least 2 options exist.
  - `PUT {$endpoint}` accepts `{ "value": string | null }`, stores it in session, and returns `204` (or `422 { "message": "..." }`). On `204`, the renderer refreshes active queries and navigates to the panel dashboard if the current record returns `403`/`404`.

## Navigation clusters (`cluster`) {#clusters}

Use `->cluster($slug, $label, $icon)` and `->clusterSection($label)` to tuck secondary resources (categories, staff, settings) under one sidebar item with a dedicated sub-navigation menu on every inner page:

- `->cluster(...)` closes any active `navigationGroup` or previous cluster; subsequent `->resource(...)` calls belong to it until the next `->navigationGroup(...)` or `->cluster(...)`.
- The cluster item appears in the sidebar only if at least one non-hidden resource inside it passes `Policy::viewAny($user)`; its badge sums `navigationBadge($user)` across visible child resources.
- `GET {path}/_schema?page=<cluster-slug>` returns `page.kind = "cluster"` so the renderer redirects to the first accessible child, or `404` when none is accessible.

## Validation messages {#validation-messages}

When the panel uses `->locale(Locale::Vi)` (default), Tinoleaf localizes default Laravel `Validator` `422` errors on `_records` and `_action` endpoints into Vietnamese and substitutes declared form/action field labels as attribute names. Setting `->locale(Locale::En)` keeps English framework messages.

:::cards
- panels/multiple-panels | Multiple panels | Register multiple `PanelProvider` classes, role-based access, the panel switcher, and `--panel`.
- navigation/global-search | Global search (⌘K) | Configure `globallySearchableColumns()` on resources and the top bar placeholder.
- panels/boot-checks | Boot checks | Full list of `Panel::check()` and `php artisan tinoleaf:check` validations.
- production | Production deployment | Deploy behind a reverse proxy with `assetPrefix`, `SESSION_PATH`, and nginx.
:::
