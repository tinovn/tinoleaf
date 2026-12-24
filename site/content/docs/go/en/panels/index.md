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
| `.Logo("/logo.svg")` | `""` (Tinoleaf leaf) | Custom same-origin logo image URL; replaces the Tinoleaf leaf in the sidebar, sign-in header, and sign-in hero illustration (unless `.LoginScene()` or `.LoginHero(..)` is enabled) |
| `.LoginScene()` | Off | Keeps the 3D leaf scene (following `ChromeColor` when set) and default hero copy on the sign-in page even when `.Logo(..)` is set; the header logo stays unchanged |
| `.LoginHero(NewLoginHero(..))` | `nil` | Replaces the 3D leaf scene and hero logo on the sign-in page with a same-origin image and optional label, title, and description (mutually exclusive with `.LoginScene()`) |
| `.EmptyEntryText("Not set")` | `—` | Text of entries without a value on record pages, 1–40 characters (since `0.4.2`). The placeholder of a `TextEntry` wins for its entry. Table cells stay empty |
| `.CompactTopbar()` | Off | Compact top bar mode: moves the light/dark toggle, language switch, and `EnvironmentLabel` (when set) from the top bar into the account menu at all widths |
| `.ContextPicker(NewContextPicker(..))` | `nil` | Mounts a working-context picker (`TopbarPicker`) on the left of the top bar backed by a same-origin `GET`/`PUT` endpoint owned by the application |
| `.BrandColor("#1a40a0")` | `""` (Tino green) | Brand colour as `#rrggbb` for primary actions, active navigation item, and brand text, automatically adjusted for WCAG AA contrast in light and dark themes |
| `.ChromeColor("#0f2a6e")` | `""` (default frame) | Frame background colour as `#rrggbb` for the sidebar, top bar, and sign-in hero in light and dark modes, independent from `BrandColor` |
| `.Locale(tinoleaf.Vi)` | `tinoleaf.Vi` | Default UI and server validation language (`tinoleaf.Vi` or `tinoleaf.En`) |
| `.Timezone("...")` | `"Asia/Ho_Chi_Minh"` | IANA time zone used for displayed dates and passed to `WidgetContext.Timezone` |
| `.Access(ability)` | Required | `auth.Ability[U]` deciding who may enter the panel |
| `.LoginGuard(fn)` | `nil` (`true`) | `func(user *U) bool` enforcing account status checks on sign-in and every request |
| `.NavigationGroup("...")` | Ungrouped | Starts a titled sidebar menu group (closing any open cluster); subsequent `.Resource(..)` calls belong to it |
| `.Cluster(slug, label, icon)` | — | Closes any open navigation group or cluster and starts a menu cluster in its own untitled sidebar group; subsequent `.Resource(..)` calls belong to it |
| `.ClusterSection("...")` | Untitled | Starts a titled section inside the currently open cluster's secondary navigation |
| `.Resource(r)` | — | Registers a `*Resource[M, U]` in menu order |
| `.CustomPage(p)` | — | Registers a standalone `*CustomPage[U]` (`kind = "custom"`) at the panel root, in a `NavigationGroup`, or inside a `Cluster` |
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
- **Custom sign-in hero (`.LoginHero(tinoleaf.NewLoginHero("/anh/dang-nhap.svg").Label(..).Title(..).Text(..))`):** emits `panel.brand.login_hero` in both `Boot` and `Page` (cannot be combined with `.LoginScene()`). The sign-in hero renders `<img src={image_url} alt="" aria-hidden="true">` covering the hero frame without distortion or overflow, replacing both the 3D leaf scene and the hero logo while keeping `Logo` in the sign-in header and sidebar. `Label` (`1..40`), `Title` (`1..120`), and `Text` (`1..240`) are optional and individually fall back to the default hero copy when omitted; if the image fails to load, the hero frame stays empty with its frame background without breaking layout.

## Compact top bar and working-context picker {#compact-topbar-and-context-picker}

```go check="NewPanel,CompactTopbar,LoginHero,NewLoginHero,ContextPicker,NewContextPicker,Access"
panel := tinoleaf.NewPanel[models.User]("admin").
	CompactTopbar().
	LoginHero(
		tinoleaf.NewLoginHero("/anh/dang-nhap.svg").
			Label("Operations workspace").
			Title("Manage operations across every unit.").
			Text("Figures and records follow the working unit selected in the top bar."),
	).
	ContextPicker(tinoleaf.NewContextPicker("Working unit", "/quan-ly/_don-vi-lam-viec")).
	Access(policies.ViewAdminPanel)
```

- **Compact top bar (`.CompactTopbar()`):** emits `panel.compact_topbar: true` in `Boot` and `Page`. Across every viewport width, the top bar omits the segmented language switch, standalone light/dark button, and environment chip, placing light/dark, language, and `EnvironmentLabel` (when set) inside `AccountMenu` while preserving `EnvironmentLabel` in the `< 768 px` sidebar drawer.
- **Working-context picker (`.ContextPicker(tinoleaf.NewContextPicker(label, endpoint))`):** emits `panel.context_picker` (`label` `1..40` chars, `endpoint` a safe root-relative path) to mount `TopbarPicker` on the left of the top bar (after the staff badge and panel switcher). Your application registers two JSON handlers at `endpoint` (using `schema.ContextChoices` and `schema.ContextOption` from `github.com/tinovn/tinoleaf/go/schema`, bypassing Inertia on the `web` group via `.Without(inertia.Middleware{}).JSON()`):
  - `GET {endpoint}` returns `200 schema.ContextChoices` with `Value *string`, `AllLabel string` (`1..60` chars, required when `Value` is `nil`), and `Options []schema.ContextOption` (up to `500` items, each with `Value` `1..64`, `Label` `1..120`, optional `Note` `1..120`). The renderer fetches `GET` once when the panel frame opens and shows the picker only when at least two total choices exist (counting `AllLabel`); failed or malformed responses log one `console.warn` and hide the picker cleanly.
  - `PUT {endpoint}` accepts `{ "value": string | null }` (with `_me` preflight and `X-XSRF-TOKEN`), persists the selection in session or cookie, and returns `204` (or `422 { message }` when invalid). On `204`, the renderer invalidates active queries and navigates back to the panel home page if the open page returns `403` or `404`; on `422` or other errors, it shows an error toast and keeps the current selection.

## Menu clusters {#menu-clusters}

When a panel grows auxiliary resources (such as categories, settings, or staff), group them with `.Cluster(slug, label, icon)` and `.ClusterSection(label)` into a single sidebar entry backed by a secondary menu on every page inside the cluster:

{{go-snippet:admin-cluster}}

- **Call order:** `.Cluster(slug, label, icon)` closes any open `NavigationGroup` or previous cluster and places the cluster entry in its own untitled `NavGroup` in declaration order. Subsequent `.Resource(..)` calls belong to the cluster until the next `.NavigationGroup(..)` or `.Cluster(..)`. `.ClusterSection(label)` opens a titled section inside the secondary menu; resources declared before the first `.ClusterSection(..)` appear in a leading untitled section.
- **Display and badges:** in sidebar `navigation`, a cluster is emitted as a standard `NavItem` (`page` = cluster `slug`, optional `icon`, and `badge` = sum of `NavigationBadge` counts of visible resources in the cluster — omitted when none return a badge, with failing badges logged and ignored). Resources inside a cluster do not appear separately in the sidebar, while their resource URLs (`{path}/{slug}`) stay unchanged. Every `list`, `create`, `edit`, and `view` page of a resource in the cluster includes `Page.cluster` (`slug`, `label`, `icon`, `sections`) so the renderer draws the secondary menu (left column on wide screens, compact bar on narrow screens) and breadcrumb trail.
- **Visibility and `HiddenInNavigation`:** a cluster entry appears in the sidebar only when at least one resource in it is not `HiddenInNavigation` and passes `CanViewAny` for the current user. `Page.cluster` applies the same filter and drops empty sections automatically. A resource with `HiddenInNavigation: true` inside a cluster is omitted from the secondary menu items and skips `NavigationBadge`, yet its own pages still receive `Page.cluster` as long as at least one other resource in the cluster is visible.
- **Cluster root page:** `GET {path}/_schema?page=<cluster-slug>` passes through panel access checks like every other page and returns `page.kind = "cluster"`, `page.title` set to the cluster label, all `page.can` flags `false`, plus `navigation` and `cluster` so the renderer redirects immediately to the first visible item; when no visible item remains, it returns `404`. The HTML shell route `GET {path}/<cluster-slug>` returns `200` with the SPA shell.
- **Boot checks:** `tinoleaf.New` stops `laravel.New` if a cluster `slug` is not a valid `Slug` (`a-z`, `0-9`, `-`, 1–64 chars, not starting with `-`), collides with any resource or other cluster slug, uses a reserved page slug (`profile`, `login`, `logout`, or starts with `_`), has no resources, calls `.ClusterSection(..)` outside a cluster, or has an empty cluster or section label.

## Validation messages {#validation-messages}

When a panel uses `.Locale(tinoleaf.Vi)` (the default), Tinoleaf translates default English `go.laravel.com/validation` messages into Vietnamese on every `422` response from panel data routes (`_records`, `_action`, and other panel data endpoints), substituting the field's declared form or action-dialog label (nested keys such as `items.0.name` use the root `items` field's label).

- With `.Locale(tinoleaf.En)`, default English framework messages stay unchanged.
- Custom rule messages set via `.Message("...")` and Tinoleaf's own messages are always preserved as written.
- Sign-in and sign-out routes (`_login`, `_logout`) keep their own messages and are not rewritten.

:::cards
- panels/appearance | Panel appearance | Configure default colour palettes, UI fonts, corner styles, and the optional user Appearance drawer.
- panels/custom-pages | Custom pages | Compose widget strips, resource-backed tables, and typed forms on a standalone `NewCustomPage[U]`.
- panels/multiple-panels | Multiple panels in one application | Register several panels, scope per-panel `Access`, use the panel switcher, and scaffold with `--panel`.
- navigation/global-search | Global search (⌘K) | Declare globally searchable columns on resources and customize the Topbar placeholder.
- panels/boot-checks | Boot checks | See every startup check `tinoleaf.New` performs during `laravel.New`.
- production | Production | Run a Go panel under a subpath with `AssetPrefix`, `SESSION_PATH`, and nginx.
:::
