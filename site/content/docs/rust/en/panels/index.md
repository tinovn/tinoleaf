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
| `.logo_url("/logo.svg")` | None (Tinoleaf leaf) | Custom same-origin logo image URL; replaces the Tinoleaf leaf in the sidebar, sign-in header, and sign-in hero illustration (unless `.login_scene()` or `.login_hero(..)` is enabled) |
| `.login_scene()` | Off | Keeps the 3D leaf scene (following `chrome_color` when set) and default hero copy on the sign-in page even when `.logo_url(..)` is set; the header logo stays unchanged |
| `.login_hero(LoginHero::new(..))` | None | Replaces the 3D leaf scene and hero logo on the sign-in page with a same-origin image and optional label, title, and description (mutually exclusive with `.login_scene()`) |
| `.login_footer(None)` | The Tinoleaf line | Text at the bottom of the sign-in pages, up to 200 characters; `None` shows no line |
| `.empty_entry_text("Not set")` | `—` | Text of entries without a value on record pages, 1–40 characters (since `0.4.2`). The placeholder of a `TextEntry` wins for its entry. Table cells stay empty |
| `.compact_topbar()` | Off | Compact top bar mode: moves the light/dark toggle, language switch, and `environment_label` (when set) from the top bar into the account menu at all widths |
| `.flush_tabs()` | Off | Every group of [page tabs](#tabs) is the same bar along the edges of the frame, above lists and custom pages alike (since `0.4.3`) |
| `.context_picker(ContextPicker::new(..))` | None | Mounts a working-context picker (`TopbarPicker`) on the left of the top bar backed by a same-origin `GET`/`PUT` endpoint owned by the application |
| `.brand_color("#1a40a0")` | None (Tino green) | Brand colour as `#rrggbb` for primary actions, active navigation item, and brand text, automatically adjusted for WCAG AA contrast in light and dark themes |
| `.chrome_color("#0f2a6e")` | None (area default) | Frame background colour as `#rrggbb` for the sidebar, top bar, and sign-in hero illustration; independent of `brand_color`, with all derived frame tokens meeting ≥ 4.5:1 contrast in light and dark themes |
| `.locale(Locale::Vi)` | `Locale::Vi` | Default UI and server validation language (`Locale::Vi` or `Locale::En`) |
| `.single_locale()` | Off | Keeps the panel in `.locale(..)` only: no language switch on the sign-in page and the top bar |
| `.timezone("...")` | `"Asia/Ho_Chi_Minh"` | IANA time zone used for displayed dates and passed to `WidgetContext.timezone` |
| `.access(fn)` | Required | `fn(&U) -> bool` deciding who may enter the panel (`view_panel`) |
| `.login_guard(fn)` | None (`true`) | `fn(&U) -> bool` enforcing account status rules (verified email, not locked/banned) on sign-in and every request |
| `.home(fn)` | Dashboard | The page [each user starts on](#home) (Rust version, since `0.4`) |
| `.sign_in(provider)` | Stored password | Checks sign-ins with [another service](/docs/rust/0.x/access/sign-in-and-sessions#sign-in-provider) (Rust version, since `0.4`) |
| `.login_ip_limit(n)` | `20` | Sign-in attempts per address in 15 minutes, for the password and for the code |
| `.content_sources(ContentSources::new()..)` | Own origin only | [Adds sources](/docs/rust/0.x/access/security-headers-and-csrf#content-sources) to the panel's Content Security Policy |
| `.navigation_group("...")` | Ungrouped | Starts a titled sidebar menu group; subsequent `.resource::<R>()` calls belong to it (closing any active menu cluster) |
| `.cluster(slug, label, icon)` | — | Starts a menu cluster in its own untitled sidebar group; subsequent `.resource::<R>()` calls join its secondary navigation until the next `.navigation_group(..)` or `.cluster(..)` |
| `.cluster_section("...")` | Untitled section | Starts a titled sub-section inside the active menu cluster; resources before the first section belong to an untitled section |
| `.tabs(slug, label, icon)` / `.end_tabs()` | — | One item inside the open menu group whose pages are tabs above the content (Rust version, since `0.4`) |
| `.resource::<R>()` | — | Registers a `Resource<User = U>` in menu order |
| `.custom_page(..)` | — | Registers a standalone `CustomPage<U>` (`kind = "custom"`) at the panel root, in a `navigation_group`, or inside a `cluster` |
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
- **Custom sign-in hero (`.login_hero(LoginHero::new("/anh/dang-nhap.svg").label(..).title(..).text(..))`):** emits `panel.brand.login_hero` in both `Boot` and `Page` (cannot be combined with `.login_scene()`). The sign-in hero renders `<img src={image_url} alt="" aria-hidden="true">` covering the hero frame without distortion or overflow, replacing both the 3D leaf scene and the hero logo while keeping `logo_url` in the sign-in header and sidebar. `label` (`1..=40`), `title` (`1..=120`), and `text` (`1..=240`) are optional and individually fall back to the default hero copy when omitted; if the image fails to load, the hero frame stays empty with its frame background without breaking layout. Pass `""` as the title or the text to show none.

## Compact top bar and working-context picker {#compact-topbar-and-context-picker}

```rust check="Panel,make,compact_topbar,login_hero,LoginHero,context_picker,ContextPicker,access"
Panel::make("admin")
    .compact_topbar()
    .login_hero(
        LoginHero::new("/anh/dang-nhap.svg")
            .label("Operations workspace")
            .title("Manage operations across every unit.")
            .text("Figures and records follow the working unit selected in the top bar."),
    )
    .context_picker(ContextPicker::new("Working unit", "/quan-ly/_don-vi-lam-viec"))
    .access(AdminPolicy::view_panel)
```

- **Compact top bar (`.compact_topbar()`):** emits `panel.compact_topbar: true` in `Boot` and `Page`. Across every viewport width, the top bar omits the segmented language switch, standalone light/dark button, and environment chip, placing light/dark, language, and `environment_label` (when set) inside `AccountMenu` while preserving `environment_label` in the `< 768 px` sidebar drawer.
- **Working-context picker (`.context_picker(ContextPicker::new(label, endpoint))`):** emits `panel.context_picker` (`label` `1..=40` chars, `endpoint` a safe root-relative path) to mount `TopbarPicker` on the left of the top bar (after the staff badge and panel switcher). Your application implements two handlers at `endpoint` (using `tinoleaf::ContextChoices` and `tinoleaf::ContextOption`):
  - `GET {endpoint}` returns `200 Json<ContextChoices>` with `value: Option<String>`, `all_label: Option<String>` (`1..=60` chars, required when `value` is `None`), and `options: Vec<ContextOption>` (up to `500` items, each with `value` `1..=64`, `label` `1..=120`, optional `note` `1..=120`). The renderer fetches `GET` once when the panel frame opens and shows the picker only when at least two total choices exist (counting `all_label`); failed or malformed responses log one `console.warn` and hide the picker cleanly.
  - `PUT {endpoint}` accepts `{ "value": string | null }` (with `_me` preflight and `X-XSRF-TOKEN`), persists the selection in session or cookie, and returns `204` (or `422 { message }` when invalid). On `204`, the renderer invalidates active queries and navigates back to the panel home page if the open page returns `403` or `404`; on `422` or other errors, it shows an error toast and keeps the current selection.

## Menu clusters (`cluster`) {#menu-clusters}

When a panel grows many configuration or lookup resources, call `.cluster(slug, label, icon)` to fold them under **one sidebar item** and display secondary navigation on every page inside the cluster. The Shop admin panel groups `Categories` and `Staff` under the `Cài đặt` cluster:

{{snippet:admin-cluster}}

- **Call order:** `.cluster(slug, label, icon)` closes any open `navigation_group` and places the cluster item in its own untitled `NavGroup` in declaration order. Every subsequent `.resource::<R>()` belongs to that cluster until the next `.navigation_group(..)` or `.cluster(..)`. Call `.cluster_section("...")` to start a titled sub-section; resources registered before the first `.cluster_section(..)` sit in an untitled section.
- **Display and badges:** the main sidebar shows a single `NavItem` whose `page` is the cluster slug, with `icon` and `badge` equal to the sum of badges from visible resources in the cluster (omitted when none returns a badge; a failing `navigation_badge` is reported through `laravel::report` and ignored as usual). Resources inside a cluster do not appear separately in main `navigation`, while their URLs (`{path}/{resource-slug}`) stay unchanged. Every `list`, `create`, `edit`, and `view` page of a cluster resource carries `Page.cluster` so the renderer draws the secondary menu (left column at `≥ 1025 px`, compact bar at `≤ 1024 px`) and breadcrumbs starting from the cluster root.
- **Permissions and `HIDDEN_IN_NAVIGATION`:** the cluster item appears in `navigation` only when at least one resource in the cluster is not `HIDDEN_IN_NAVIGATION` and passes `can_view_any(user)`. Sub-items in `Page.cluster` apply the same filter and drop empty sections. A `HIDDEN_IN_NAVIGATION` resource inside a cluster still receives `Page.cluster` on its pages when at least one sibling is visible, without appearing as a sub-item or calling `navigation_badge`.
- **Cluster root page:** `GET {path}/_schema?page=<cluster-slug>` passes through the standard panel access gate (`401`/`403`) and returns a `Page` with `page.kind = "cluster"`, `page.title` set to the cluster label, all `page.can` flags `false`, `navigation`, and `cluster` so the renderer redirects to the first visible item; when no items are visible to the user, it returns `404`. The HTML shell route `GET {path}/<cluster-slug>` returns `200` with the SPA shell like any other panel page.
- **Boot checks (`Panel::check`):** startup aborts with a fix-it message if the cluster slug is not a valid `Slug` (`a-z`, `0-9`, `-`, 1–64 chars, no leading `-`), uses a reserved page name (`profile`, `login`, `logout`, or starts with `_`), collides with another cluster or resource slug, declares no resources, calls `.cluster_section(..)` outside a cluster, or leaves a cluster or section label empty.

## Pages as tabs (`tabs`) {#tabs}

`.tabs(slug, label, icon)` gives several pages one menu item and shows them as a row of tabs above the content (Rust version, since `0.4`):

```rust check="Panel,navigation_group,resource,tabs,end_tabs"
Panel::make("admin")
    .navigation_group("Sales")
    .resource::<OrderResource>()
    .tabs("customers", "Customers", Icon::Users)
    .resource::<CustomerResource>()
    .resource::<CompanyResource>()
    .end_tabs()
    .resource::<QuoteResource>()
```

- **Place in the menu:** unlike a cluster, the item stays inside the open `navigation_group`, in declaration order. After a `.cluster(..)`, it goes into an untitled group of its own.
- **What becomes a tab:** every resource and custom page added until `.end_tabs()`, or until the next `.tabs(..)`, `.navigation_group(..)`, or `.cluster(..)`.
- **Permissions:** the item opens the first tab the user may see, and disappears when there is none.
- **Badges:** each tab shows its own count, and the item shows their sum.
- **Pages that fill the screen (`.full()`):** the row becomes the toolbar of the page, and your component can put buttons at its end with [`TabRowActions`](/docs/rust/0.x/panels/custom-pages#app-blocks).
- **One look for the whole group (`Panel::flush_tabs()`, since `0.4.3`):** by default the row is a toolbar only above pages that fill the screen, and a white card above the others. With `.flush_tabs()` it is the same toolbar above all of them, lists too: it keeps its place while the page scrolls and while the next one loads. The pages of one record leave the row out either way.
- **Addresses:** each page keeps its own URL. The item's slug follows the same startup checks as a cluster's.

## A home page per user (`home`) {#home}

By default everyone starts on the dashboard. `.home(fn)` picks a page for each user instead, as the slug of a resource or custom page (Rust version, since `0.4`):

```rust check="Panel,home"
Panel::make("admin")
    .access(AdminPolicy::view_panel)
    .home(|user: &User| if user.role == "support" { "inbox" } else { "orders" })
```

- The menu no longer has a dashboard item, and opening the panel's address leads to the chosen page.
- Users who may not open that page start on the first item of their menu. An unknown slug counts as such a page.
- `.home(..)` replaces the dashboard, so the app does not start when the panel also has a `.widget(..)`.

## Validation messages {#validation-messages}

When a panel uses `.locale(Locale::Vi)` (the default), Tinoleaf translates default English `laravel-rust` validation messages into Vietnamese on every `422` response from panel data routes (`_records`, `_action`, and other panel data endpoints), substituting the field's declared form or action-dialog label (nested keys such as `items.0.name` use the root `items` field's label).

- With `.locale(Locale::En)`, default English framework messages stay unchanged.
- Custom rule messages set via `.message("...")` and Tinoleaf's own messages are always preserved as written.
- Sign-in and sign-out routes (`_login`, `_logout`) keep their own messages and are not rewritten.

:::cards
- panels/appearance | Panel appearance | Configure default colour palettes, UI fonts, corner styles, and the optional user Appearance drawer.
- panels/custom-pages | Custom pages | Compose widget strips, resource-backed tables, and typed forms on a standalone `CustomPage<U>`.
- panels/multiple-panels | Multiple panels in one application | Register several panels, scope per-panel `access`, use the panel switcher, and scaffold with `--panel`.
- navigation/global-search | Global search (⌘K) | Declare globally searchable columns on resources and customize the Topbar placeholder.
- panels/boot-checks | Boot checks | See every startup validation `Panel::check` runs before serving requests.
- production | Production | Run a panel under a subpath with `asset_prefix`, `SESSION_PATH`, and nginx.
:::
