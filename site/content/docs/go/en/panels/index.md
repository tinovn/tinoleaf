---
title: Panels
navTitle: Overview
sectionTitle: Panels
description: Configure an admin panel's URL path, branding, brand colour, same-origin logo, locale, time zone, navigation groups, resources, and widgets in Go.
order: 80
---

A `*tinoleaf.Panel[U]` defines one complete admin area mounted at a URL prefix (such as `/admin`) for your application's user struct `U`. Build it with `tinoleaf.NewPanel[U]` and install it via `tinoleaf.New(panel)` in `laravel.Options.Packages`.

{{go-snippet:panel}}

## All `Panel` builder methods {#panel-options}

| Method | Default | Purpose |
| --- | --- | --- |
| `NewPanel[U](id)` | — | Creates a panel with slug `id` at `/{id}` (an application can register multiple panels sharing or differing in user struct `U`) |
| `.Path("/admin")` | `"/" + id` | URL prefix where the HTML shell and JSON endpoints are mounted |
| `.AssetPrefix("/go")` | `""` | Optional subpath prepended to `/vendor/tinoleaf/` URLs in the HTML shell behind a stripping reverse proxy |
| `.Brand("Shop")` | `id` | Brand name shown in the sidebar header, sign-in card, and browser `<title>` |
| `.Logo("/logo.svg")` | `""` (Tinoleaf leaf) | Custom same-origin logo image URL; replaces the Tinoleaf leaf in the sidebar, sign-in header, and sign-in hero illustration (unless `.LoginScene()` is enabled) |
| `.LoginScene()` | Off | Keeps the 3D leaf scene (following `ChromeColor` when set) and default hero copy on the sign-in page even when `.Logo(..)` is set; the header logo stays unchanged |
| `.BrandColor("#1a40a0")` | `""` (Tino green) | Brand colour as `#rrggbb` for primary actions, active navigation item, and brand text, automatically adjusted for WCAG AA contrast in light and dark themes |
| `.ChromeColor("#0f2a6e")` | `""` (default frame) | Frame background colour as `#rrggbb` for the sidebar, top bar, and sign-in hero in light and dark modes, independent from `BrandColor` |
| `.Locale(tinoleaf.Vi)` | `tinoleaf.Vi` | Default UI and server validation language (`tinoleaf.Vi` or `tinoleaf.En`) |
| `.Timezone("...")` | `"Asia/Ho_Chi_Minh"` | IANA time zone used for displayed dates and passed to `WidgetContext.Timezone` |
| `.Access(ability)` | Required | `auth.Ability[U]` deciding who may enter the panel |
| `.LoginGuard(fn)` | `nil` (`true`) | `func(user *U) bool` enforcing account status checks on sign-in and every request |
| `.NavigationGroup("...")` | Ungrouped | Starts a titled sidebar menu group; subsequent `.Resource(..)` calls belong to it |
| `.Resource(r)` | — | Registers a `*Resource[M, U]` in menu order |
| `.Widget(w)` | — | Appends a `*StatsWidget[U]`, `*ChartWidget[U]`, or `*TableWidget[M, U]` to the dashboard |
| `.GlobalSearchPlaceholder("...")` | Locale default | Custom placeholder shown inside the Topbar global search bar (`⌘K`) |

## Brand colour, chrome colour, and logo {#brand-colour-and-logo}

Each panel can carry its own brand colour, chrome colour, and logo image without editing CSS or rebuilding the embedded bundle. In the Go Shop example, the **Bếp & Kho** warehouse panel sets both `.BrandColor(..)` and `.ChromeColor(..)`:

{{go-snippet:warehouse-chrome-color}}

You can combine both colours with a same-origin logo on the same builder:

```go check="NewPanel,Brand,BrandColor,ChromeColor,Logo,LoginScene,Access"
panel := tinoleaf.NewPanel[models.User]("warehouse").
	Brand("Kitchen & Warehouse").
	BrandColor("#0f766e").
	ChromeColor("#134e4a").
	Logo("/images/warehouse-logo.svg").
	LoginScene().
	Access(policies.ViewWarehousePanel)
```

- **Brand colour (`.BrandColor("#rrggbb")`):** colours primary buttons, brand text, and interactive accents. `tinoleaf.New` validates the `#` plus six hex digits format during `laravel.New`. Leaving it empty keeps the default Tino green tokens untouched. When set, the renderer writes the derived CSS variables via CSSOM on the root element (CSP-safe, no `<style>` tags) and enforces **WCAG 2.1 AA contrast (≥ 4.5:1)** in both light and dark modes:
  - Primary button fills and the active sidebar item (`--color-brand-fill`, `--color-nav-cur-bg`) always pair with white text (`--color-on-brand`); colours below 4.5:1 against white are darkened until they pass, while colours that already pass stay exact; `--color-brand-fill-hover` is always darker than `--color-brand-fill`.
  - Brand-coloured text and icons (`--color-brand-ink`) meet ≥ 4.5:1 on the light panel surface (`#ffffff`) and are lightened to meet ≥ 4.5:1 on the dark panel surface (`#111815`), recomputing automatically when switching themes.
  - `--color-brand` keeps the exact base colour for non-text accents (dots, progress bars); `--color-brand-50/100/200` derive light tints in light mode and translucent tints in dark mode.
- **Chrome colour (`.ChromeColor("#rrggbb")`):** completely independent from `BrandColor`. When set, the sidebar, top bar, and sign-in hero illustration (including the leaf scene) take their palette from the chrome colour across both customer and staff areas in light and dark themes (darkened appropriately in dark mode). Every text/surface pair in the frame (primary/secondary/muted text, active item with a distinguishing border, count badges, search box, environment chip, panel switcher pill) meets **≥ 4.5:1** contrast and is applied via CSSOM without `<style>` tags. Leaving it unset leaves every default frame token untouched; invalid `#rrggbb` values fail boot just like `BrandColor`.
- **Same-origin logo (`.Logo(..)`):** the image must be served from the same origin (`img-src 'self' data:` in CSP; off-origin or non-HTTP(S) URLs are ignored). When valid, the logo appears in the sidebar, the sign-in header, and by default **replaces the 3D leaf illustration** in the sign-in hero panel (`AuthHero`) — centered at a moderate size while preserving the hero title and description. Without `Logo`, the default leaf illustration remains.
- **Keep the 3D leaf scene with a logo (`.LoginScene()`):** emits `panel.brand.login_scene: true` in both `Boot` and `Page` (omitted when unset). The sign-in hero panel keeps the 3D leaf scene (tinted by `ChromeColor` when set) together with the default label, title, and description even when a same-origin `.Logo(..)` is configured, while the logo stays in the sign-in header and sidebar. Enabling `.LoginScene()` without `Logo` behaves the same as the default.

## Validation messages {#validation-messages}

When a panel uses `.Locale(tinoleaf.Vi)` (the default), Tinoleaf translates default English `go.laravel.com/validation` messages into Vietnamese on every `422` response from panel data routes (`_records`, `_action`, and other panel data endpoints), substituting the field's declared form or action-dialog label (nested keys such as `items.0.name` use the root `items` field's label).

- With `.Locale(tinoleaf.En)`, default English framework messages stay unchanged.
- Custom rule messages set via `.Message("...")` and Tinoleaf's own messages are always preserved as written.
- Sign-in and sign-out routes (`_login`, `_logout`) keep their own messages and are not rewritten.

:::cards
- panels/multiple-panels | Multiple panels in one application | Register several panels, scope per-panel `Access`, use the panel switcher, and scaffold with `--panel`.
- navigation/global-search | Global search (⌘K) | Declare globally searchable columns on resources and customize the Topbar placeholder.
- panels/boot-checks | Boot checks | See every startup check `tinoleaf.New` performs during `laravel.New`.
- production | Production | Run a Go panel under a subpath with `AssetPrefix`, `SESSION_PATH`, and nginx.
:::
