---
title: Panels
navTitle: Overview
sectionTitle: Panels
description: Configure an admin panel's URL path, branding, brand colour, same-origin logo, locale, time zone, navigation groups, resources, and widgets in Rust.
order: 80
---

A `Panel<U>` defines one complete admin area mounted at a URL prefix (such as `/admin`) for your application's user model `U`. Register it on `TinoleafServiceProvider::<React>::new().panel(crate::admin::panel)`.

{{snippet:panel}}

## All `Panel` builder options {#panel-options}

| Method | Default | Purpose |
| --- | --- | --- |
| `Panel::make(id)` | — | Creates a panel with slug `id` at `/{id}` (an application can register multiple panels sharing or differing in user type `U`) |
| `.path("/admin")` | `"/{id}"` | URL prefix where the HTML shell and JSON endpoints are mounted |
| `.asset_prefix("/rust")` | `""` | Optional subpath prepended to `/vendor/tinoleaf/` URLs in the HTML shell behind a stripping reverse proxy |
| `.brand("Shop")` | `id` | Brand name shown in the sidebar header, sign-in card, and browser `<title>` |
| `.logo_url("/logo.svg")` | None (Tinoleaf leaf) | Custom same-origin logo image URL; replaces the Tinoleaf leaf in the sidebar, sign-in header, and sign-in hero illustration (unless `.login_scene()` is enabled) |
| `.login_scene()` | Off | Keeps the 3D leaf scene (following `chrome_color` when set) and default hero copy on the sign-in page even when `.logo_url(..)` is set; the header logo stays unchanged |
| `.brand_color("#1a40a0")` | None (Tino green) | Brand colour as `#rrggbb` for primary actions, active navigation item, and brand text, automatically adjusted for WCAG AA contrast in light and dark themes |
| `.chrome_color("#0f2a6e")` | None (area default) | Frame background colour as `#rrggbb` for the sidebar, top bar, and sign-in hero illustration; independent of `brand_color`, with all derived frame tokens meeting ≥ 4.5:1 contrast in light and dark themes |
| `.locale(Locale::Vi)` | `Locale::Vi` | Default UI and server validation language (`Locale::Vi` or `Locale::En`) |
| `.timezone("...")` | `"Asia/Ho_Chi_Minh"` | IANA time zone used for displayed dates and passed to `WidgetContext.timezone` |
| `.access(fn)` | Required | `fn(&U) -> bool` deciding who may enter the panel (`view_panel`) |
| `.login_guard(fn)` | None (`true`) | `fn(&U) -> bool` enforcing account status rules (verified email, not locked/banned) on sign-in and every request |
| `.navigation_group("...")` | Ungrouped | Starts a titled sidebar menu group; subsequent `.resource::<R>()` calls belong to it |
| `.resource::<R>()` | — | Registers a `Resource<User = U>` in menu order |
| `.widget(..)` | — | Appends a `StatsWidget<U>`, `ChartWidget<U>`, or `TableWidget<R>` to the dashboard |
| `.global_search_placeholder("...")` | Locale default | Custom placeholder shown inside the Topbar global search bar (`⌘K`) |

## Brand colour, frame colour, and logo {#brand-colour-and-logo}

Each panel can carry its own brand colour, frame colour, and logo image without editing CSS or rebuilding the embedded bundle. The Shop demo's warehouse panel pairs `.brand_color(..)` with `.chrome_color(..)`:

{{snippet:warehouse-chrome-color}}

```rust check="Panel,make,brand,brand_color,chrome_color,logo_url,login_scene,access"
Panel::make("warehouse")
    .brand("Kitchen & Warehouse")
    .brand_color("#0f766e")
    .chrome_color("#134e4a")
    .logo_url("/images/warehouse-logo.svg")
    .login_scene()
    .access(WarehousePolicy::view_panel)
```

- **Brand colour (`.brand_color("#rrggbb")`):** `Panel::check` validates the `#` plus six hex digits format at boot. Leaving it unset keeps the default Tino green tokens untouched. When set, the renderer writes the derived CSS variables via CSSOM on the root element (CSP-safe, no `<style>` tags) and enforces **WCAG 2.1 AA contrast (≥ 4.5:1)** in both light and dark modes:
  - Primary button fills and the active sidebar item (`--color-brand-fill`, `--color-nav-cur-bg`) always pair with white text (`--color-on-brand`); colours below 4.5:1 against white are darkened until they pass, while colours that already pass stay exact; `--color-brand-fill-hover` is always darker than `--color-brand-fill`.
  - Brand-coloured text and icons (`--color-brand-ink`) meet ≥ 4.5:1 on the light panel surface (`#ffffff`) and are lightened to meet ≥ 4.5:1 on the dark panel surface (`#111815`), recomputing automatically when switching themes.
  - `--color-brand` keeps the exact base colour for non-text accents (dots, progress bars); `--color-brand-50/100/200` derive light tints in light mode and translucent tints in dark mode.
- **Frame colour (`.chrome_color("#rrggbb")`):** independent from `brand_color` — `brand_color` still styles primary buttons and brand text inside the content area, while `chrome_color` paints the **sidebar, top bar, and sign-in hero panel** (including the leaf illustration hue when no `logo_url` is set or when `login_scene` is enabled) across both customer and staff areas. Leaving it unset leaves every frame token untouched. When set, `Panel::check` requires `#` plus six hex digits, and the server emits `panel.brand.chrome_color` in both `Boot` (the HTML shell) and `Page`. The renderer derives all frame tokens (primary/secondary/muted text, hover fill, active item fill/border, counts, dividers, search input, avatar, panel pill, environment chip) via a CSP-safe CSSOM stylesheet at **≥ 4.5:1** contrast in both light and dark modes (darkened further for dark mode).
- **Same-origin logo (`.logo_url(..)`):** the image must be served from the same origin (`img-src 'self' data:` in CSP; off-origin or non-HTTP(S) URLs are ignored). When valid, the logo appears in the sidebar, the sign-in header, and by default **replaces the 3D leaf illustration** in the sign-in hero panel (`AuthHero`) — centered at a moderate size while preserving the hero title and description. Without `logo_url`, the default leaf illustration remains.
- **Keep the 3D leaf scene with a logo (`.login_scene()`):** emits `panel.brand.login_scene: true` in both `Boot` and `Page` (omitted when unset). The sign-in hero panel keeps the 3D leaf scene (tinted by `chrome_color` when set) together with the default label, title, and description even when a same-origin `.logo_url(..)` is configured, while the logo stays in the sign-in header and sidebar. Enabling `.login_scene()` without `logo_url` behaves the same as the default.

## Validation messages {#validation-messages}

When a panel uses `.locale(Locale::Vi)` (the default), Tinoleaf translates default English `laravel-rust` validation messages into Vietnamese on every `422` response from panel data routes (`_records`, `_action`, and other panel data endpoints), substituting the field's declared form or action-dialog label (nested keys such as `items.0.name` use the root `items` field's label).

- With `.locale(Locale::En)`, default English framework messages stay unchanged.
- Custom rule messages set via `.message("...")` and Tinoleaf's own messages are always preserved as written.
- Sign-in and sign-out routes (`_login`, `_logout`) keep their own messages and are not rewritten.

:::cards
- panels/multiple-panels | Multiple panels in one application | Register several panels, scope per-panel `access`, use the panel switcher, and scaffold with `--panel`.
- navigation/global-search | Global search (⌘K) | Declare globally searchable columns on resources and customize the Topbar placeholder.
- panels/boot-checks | Boot checks | See every startup validation `Panel::check` runs before serving requests.
- production | Production | Run a panel under a subpath with `asset_prefix`, `SESSION_PATH`, and nginx.
:::
