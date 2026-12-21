---
title: Custom pages
navTitle: Custom pages
description: Build standalone operational screens (kind = "custom") on a Go Panel by composing widget strips, resource-backed tables, and typed forms with deny-by-default authorization.
order: 83
---

When an admin screen does not map to the CRUD lifecycle of a single record — such as **Shift operations**, a reconciliation desk, or an operational preferences screen — build a `*tinoleaf.CustomPage[U]` with `tinoleaf.NewCustomPage[U]` and register it via `.CustomPage(..)`. Custom pages emit pure `schema/v1` JSON (`page.kind = "custom"`), composing three standard building blocks (`widgets`, `table`, `form`) on the Tino Design System grid without server-supplied raw HTML or inline scripts.

:::showcase custom-page

## Declaring and registering a `CustomPage` {#declaring-a-custom-page}

In the Go Shop example app, the **Shift operations** (`/admin/shift-ops`) page sits under the `"Bán hàng"` navigation group and combines live shift KPIs, a narrowed waiting-orders table, a cache-backed handover form, and a header action:

{{go-snippet:custom-page-shift-ops}}

Register `.CustomPage(..)` at the panel root, inside `.NavigationGroup(..)`, or inside `.Cluster(..)` / `.ClusterSection(..)`:

```go check="NewPanel,Access,NavigationGroup,CustomPage,Cluster,ClusterSection"
panel := tinoleaf.NewPanel[models.User]("admin").
	Access(policies.ViewPanel).
	NavigationGroup("Sales").
	Resource(orders).
	CustomPage(ShiftOpsPage(orders, products)).
	Cluster("settings", "Settings", schema.IconGear).
	ClusterSection("Operations").
	CustomPage(StorePreferencesPage())
```

## The three block types (`blocks`) {#block-types}

Blocks render in the exact order chained on `*tinoleaf.CustomPage[U]`:

| `CustomPage[U]` method | Schema block (`CustomPageBlock`) | Data endpoint | Behavior & permission scope |
| --- | --- | --- | --- |
| `.Widgets(id, w...)` / `.WidgetsTitled(id, title, w...)` | `type: "widgets"` | `GET {path}/_widgets/{widget}` | Renders `*StatsWidget[U]`, `*ChartWidget[U]`, and `*TableWidget[M, U]`. Widgets failing `CanView` are omitted (empty groups are dropped). |
| `.Table(NewPageTable[M, U](id, title, res) ..)` | `type: "table"` | `GET {path}/_pages/{page}/_tables/{block}` | Read-only table bound to a `*Resource[M, U]` registered on the same panel. Always enforces `res.CanViewAny` and `res.Query(ctx, user)` before `.Narrow(fn)`. Multiple tables on one page paginate, search, and filter independently without mutating the page URL. |
| `.Form(NewPageForm[In, U](id, title) ..)` | `type: "form"` | `GET \| PUT {path}/_pages/{page}/_forms/{block}` | Standalone typed form hydrated by `.Fill(fn)` (receiving `PageFormContext[U]`) and validated/saved via `.Save(fn)` (plus `_options/{field}` for relationship selects). When `CanSave` denies access or `.Save(..)` is omitted, every control renders read-only and the Save button is hidden. |

## Header actions and navigation badges {#header-actions-and-badges}

- **Navigation badge (`.NavigationBadge(fn)`):** receives `(ctx context.Context, user *U)` and returns `(int64, error)`. Values `> 0` render a badge beside the sidebar item (and add to the parent cluster's aggregated badge when placed inside a cluster).
- **Hidden from menus (`.HiddenInNavigation()`):** omits the page from sidebar and cluster menus while keeping `{path}/{slug}` and all `CanAccess` checks active.
- **Page header actions (`.HeaderAction(NewHeaderAction / NewHeaderActionWithInput)`):** rendered in `PageHeader` with optional confirmations, required reason inputs, typed dialog fields, or safe link actions (`.URL(..)`). Triggering an action calls `POST {path}/_pages/{page}/_actions/{action}`, displays the returned `toast`, and refreshes tables and widgets on the page without discarding unsaved typing inside open `PageForm` blocks.

## Deny-by-default security and boot checks {#security-and-boot-checks}

Every custom-page endpoint enforces **deny-by-default** policies and **`403` before `422`** (authorization runs before reading or validating JSON bodies, even on an empty `{}` payload):

- **Mandatory `.CanAccess(ability)`:** omitting `CanAccess` on any `CustomPage` fails `tinoleaf.New` during `laravel.New`.
- **Mandatory `.CanSave(ability)` with `.Save(..)`:** any `PageForm` with `Save` but no `CanSave` fails boot; every `HeaderAction` requires `CanRun` and forbids `Authorize` methods on input structs.
- **Zero out-of-scope row leakage:** every `NewPageTable` must reference a `*Resource[M, U]` registered on the same panel, hides itself from `_schema` when `CanViewAny` denies access, returns `403` on direct `_tables/{block}` requests, and always starts from `Resource.Query(ctx, user)` (live rows only) before applying `.Narrow(..)`.
- **Sensitive-field and state-tampering guards:** startup checks reject credential/secret columns or fields (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …) on `PageTable` and `PageForm`, and disallow `NewFileUpload` and `NewMultiSelectRelation` on `PageForm`. At runtime, `GET _forms/{block}` projects only declared form fields and `PUT _forms/{block}` blocks writes to fields hidden or locked by `VisibleWhen` / `DisabledWhen` relative to the current `Fill` state.
- **Slug collision prevention:** custom page slugs must match `Slug` and cannot collide with any `Resource`, `Cluster`, or reserved name (`dashboard`, `profile`, `login`, `logout`, or `_` prefix).

:::cards
- panels | Panels overview | Review all `NewPanel[U]` builder methods, navigation groups, and menu clusters.
- panels/boot-checks | Boot checks | Full list of startup validations enforced by `tinoleaf.New`.
- widgets | Dashboard widgets | Build `NewStatsWidget`, `NewChartWidget`, and `NewTableWidget` blocks reusable on custom pages.
- actions/custom-actions | Custom actions | Configure `NewHeaderAction` dialogs, confirmations, and `ActionOutcome` responses.
:::
