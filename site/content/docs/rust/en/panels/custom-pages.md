---
title: Custom pages
navTitle: Custom pages
description: Build standalone operational screens (kind = "custom") on a Rust Panel by composing widget strips, resource-backed tables, and typed forms with deny-by-default authorization.
order: 83
---

When an admin screen does not map to the CRUD lifecycle of a single record — such as **Shift operations**, a reconciliation desk, or an operational preferences screen — declare a `CustomPage<U>` and register it with `.custom_page(..)`. Custom pages emit pure `schema/v1` JSON (`page.kind = "custom"`), composing standard building blocks (`widgets`, `table`, `form`) and your own React components (`app`) on the Tino Design System grid without server-supplied raw HTML or inline scripts.

:::showcase custom-page

## Declaring and registering a `CustomPage` {#declaring-a-custom-page}

In the Shop example app, the **Shift operations** (`/admin/shift-ops`) page sits under the `"Bán hàng"` navigation group and combines live shift KPIs, a narrowed waiting-orders table, a cache-backed handover form, and a header action:

{{snippet:custom-page-shift-ops}}

You can register a custom page at the panel root, inside a `.navigation_group(..)`, or inside a `.cluster(..)` / `.cluster_section(..)`:

```rust check="Panel,make,navigation_group,custom_page,cluster,cluster_section,access"
Panel::make("admin")
    .access(AdminPolicy::view_panel)
    .navigation_group("Sales")
    .resource::<OrderResource>()
    .custom_page(shift_ops_page())
    .cluster("settings", "Settings", Icon::Gear)
    .cluster_section("Operations")
    .custom_page(store_preferences_page())
```

## The block types (`blocks`) {#block-types}

Blocks render in the exact order chained on `CustomPage<U>`:

| `CustomPage<U>` method | Schema block (`CustomPageBlock`) | Data endpoint | Behavior & permission scope |
| --- | --- | --- | --- |
| `.widgets(id, [..])` / `.widgets_titled(id, title, [..])` | `type: "widgets"` | `GET {path}/_widgets/{widget}` | Renders `StatsWidget<U>`, `ChartWidget<U>`, and `TableWidget<R>`. Widgets failing `widget.visible(user)` are filtered out (empty groups are omitted). |
| `.table(PageTable::<R>::make(id, title) ..)` | `type: "table"` | `GET {path}/_pages/{page}/_tables/{block}` | Read-only table bound to a `Resource` registered on the same panel. Always enforces `R::can_view_any(user)` and `R::query(user)` before `.narrow(fn)`. Multiple tables on one page paginate, search, and filter independently without clobbering the page URL. |
| `.form(PageForm::<In, U>::make(id, title) ..)` | `type: "form"` | `GET \| PUT {path}/_pages/{page}/_forms/{block}` | Standalone typed form hydrated by `.fill(fn)` and validated/saved via `.save(fn)` (plus `_options/{field}` for relationship selects). When `can_save(user)` returns `false` or `.save(..)` is omitted, every control renders read-only and the Save button is hidden. |
| `.app(component, props)` / `.app_block(id, component, props)` | `type: "app"` | — | Draws a React component your app registered under that name. See below. |

## Your own React components {#app-blocks}

For a screen that widgets, tables, and forms cannot express, draw a React component of your own (Rust version, since `0.4`):

```rust check="CustomPage,make,can_access,full,app"
CustomPage::make("inbox", "Inbox")
    .can_access(SupportPolicy::reply)
    .full()
    .app("support.inbox", |user: &User| json!({ "view": "waiting", "agent": user.id }))
```

- **Names:** `component` is lowercase letters and digits in parts joined by `.` or `-`. Register it under the same name in `mount({ blocks })` of [a bundle you build yourself](/docs/rust/0.x/core-concepts/renderer-crate#own-bundle). A name the bundle does not know shows an "unsupported" box; the rest of the page works.
- **Props:** the closure receives the current user on every `_schema` request and returns a JSON object. The props reach the browser, so include only what this user may see.
- **After a change:** `useRouter().refresh()` of the renderer loads the record, lists, counts, and props of the open page again, in place (since `0.4.2`). Components stay mounted, so tabs, scrolling, and typed text are kept; forms are not loaded again. It returns a promise that resolves when the new data is there, and works on record, list, and custom pages.
- **`.full()`:** draws the page without its header and padding, over the whole height under the top bar. The description and header actions are not drawn.
- **Buttons on the row of tabs:** in a [group of pages as tabs](/docs/rust/0.x/panels#tabs), put the buttons of your component into `<TabRowActions>` to draw them at the end of the row (since `0.4.2`). On a page without such a row they appear where you wrote them. They still belong to your component: they share its state and leave with it when the tab changes. On a `.full()` page the row is a toolbar 56 px high from edge to edge, with its first label 16 px from the edge.

  ```tsx
  import { TabRowActions } from "@tinoleaf/renderer";

  <TabRowActions>
    <Button onClick={compose}>Compose</Button>
  </TabRowActions>
  ```

- **Block ID:** the component name with `-` for `.`. To show one component twice, give each block an ID with `.app_block(id, component, props)`.
- **Startup checks:** a badly written component name, two blocks with the same ID, or a missing `.can_access(..)` stops the app.

On a record's view page, use [AppEntry](/docs/rust/0.x/infolists#app-entry). To let a component load from other sites, use [content_sources](/docs/rust/0.x/access/security-headers-and-csrf#content-sources).

## Header actions and navigation badges {#header-actions-and-badges}

- **Navigation badge (`.navigation_badge(fn)`):** receives `&U` and returns a future resolving to `laravel::Result<Option<u64>>`. Returning `Some(n)` with `n > 0` renders a count badge next to the sidebar item (and contributes to the parent cluster's aggregated badge when placed inside a cluster). `.navigation_badge_color(|user| Some(Color::Danger))` sets its color (since `0.4`).
- **Hidden from menus (`.hidden_in_navigation()`):** omits the page from sidebar and cluster menus while keeping `{path}/{slug}` and all `can_access` policy gates active.
- **Page header actions (`.header_action(HeaderAction::make(..) / HeaderAction::with_input::<In>(..))`):** rendered in `PageHeader` with optional confirmation dialogs, required reason inputs, typed dialog fields, or safe link actions (`.url(..)`). Running an action posts to `POST {path}/_pages/{page}/_actions/{action}`, shows the returned `toast`, and refreshes tables and widgets on the page without discarding unsaved typing inside open `PageForm` blocks.

## Deny-by-default security and `Panel::check` {#security-and-boot-checks}

Every custom-page endpoint enforces **deny-by-default** policies and **`403` before `422`** (authorization runs before reading or validating JSON bodies, even on an empty `{}` payload):

- **Mandatory `.can_access(fn)`:** omitting `.can_access(..)` on any `CustomPage` aborts startup in `Panel::check()`.
- **Mandatory `.can_save(fn)` with `.save(..)`:** any `PageForm` with a save handler but no `.can_save(..)` aborts startup, and every `HeaderAction` must declare `.can_run(..)`.
- **Zero out-of-scope row leakage:** every `PageTable<R>` must reference a `Resource` registered on the same panel, hides itself from `_schema` when `!R::can_view_any(user)`, returns `403` on direct `_tables/{block}` calls, and always scopes queries through `R::query(user)` (live rows only) before applying `.narrow(..)`.
- **Sensitive-field and state-tampering guards:** `Panel::check()` rejects credential/secret columns or fields (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …) on `PageTable` and `PageForm`, and disallows `FileUpload` and `MultiSelect::belongs_to_many` on `PageForm`. At runtime, `GET _forms/{block}` projects only declared form fields and `PUT _forms/{block}` rejects writes to fields hidden or locked by `visible_when` / `disabled_when` against the live `fill` state.
- **Slug collision prevention:** custom page slugs must match `Slug` and cannot collide with any `Resource`, `Cluster`, or reserved name (`dashboard`, `profile`, `login`, `logout`, or `_` prefix).

:::cards
- panels | Panels overview | Review all `Panel<U>` builder options, navigation groups, and menu clusters.
- panels/boot-checks | Boot checks | Full list of startup validations enforced by `Panel::check`.
- widgets | Dashboard widgets | Build `StatsWidget`, `ChartWidget`, and `TableWidget` blocks reusable on custom pages.
- actions/custom-actions | Custom actions | Configure `HeaderAction` dialogs, confirmations, and `ActionOutcome` responses.
:::
