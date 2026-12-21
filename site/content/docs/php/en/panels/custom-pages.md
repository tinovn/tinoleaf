---
title: Custom pages
navTitle: Custom pages
description: Build standalone operational screens (kind = "custom") on a PHP Panel by composing widget strips, resource-backed tables, and validated standalone forms with deny-by-default authorization.
order: 83
---

When an admin screen does not map to the CRUD lifecycle of a single Eloquent record — such as **Shift operations**, a reconciliation desk, or an operational preferences screen — build a `Tinoleaf\Pages\CustomPage` with `CustomPage::make($slug, $title)` and register it via `->customPage(...)`. Custom pages emit pure `schema/v1` JSON (`page.kind = "custom"`), composing three standard building blocks (`widgets`, `table`, `form`) on the Tino Design System grid without server-supplied raw HTML or inline scripts.

:::showcase custom-page

## Declaring and registering a `CustomPage` {#declaring-a-custom-page}

In the PHP Shop example app, the **Shift operations** (`/admin/shift-ops`) page sits under the `'Bán hàng'` navigation group and combines live shift KPIs, a narrowed waiting-orders table, a cache-backed handover form, and a header action:

{{php-snippet:custom-page-shift-ops}}

Attach `->customPage(...)` at the `Panel` root, inside `->navigationGroup(...)`, or inside `->cluster(...)` / `->clusterSection(...)`:

```php check="Panel,CustomPage,Icon,access,navigationGroup,customPage,cluster,clusterSection"
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Schema\Icon;

$panel
    ->access([AdminPanelPolicy::class, 'viewPanel'])
    ->navigationGroup('Sales')
    ->resource(OrderResource::class)
    ->customPage(CustomPage::make('shift-ops', 'Shift operations')->canAccess([AdminPanelPolicy::class, 'viewPanel']))
    ->cluster('settings', 'Settings', Icon::Gear)
    ->clusterSection('Operations')
    ->customPage(CustomPage::make('store-prefs', 'Store preferences')->canAccess([AdminPanelPolicy::class, 'viewPanel']));
```

## The three block types (`blocks`) {#block-types}

Blocks render in the exact order declared on `CustomPage`:

| `CustomPage` method | Schema block (`CustomPageBlock`) | Data endpoint | Behavior & permission scope |
| --- | --- | --- | --- |
| `->widgets($id, [...])` / `->widgetsTitled($id, $title, [...])` | `type: "widgets"` | `GET {path}/_widgets/{widget}` | Renders `StatsWidget`, `ChartWidget`, and `TableWidget`. Widgets failing `canView` are filtered out (empty groups are omitted). |
| `->table(PageTable::make($id, $title, Resource::class) ..)` | `type: "table"` | `GET {path}/_pages/{page}/_tables/{block}` | Read-only table bound to a `Tinoleaf\Resource` class registered on the same panel. Always enforces `Resource::canViewAny($user)` and `Resource::query($user)` before wrapping `->narrow(...)` inside `RecordScope::narrow`. Multiple tables on one page paginate, search, and filter independently without mutating the page URL. |
| `->form(PageForm::make($id, $title) ..)` | `type: "form"` | `GET \| PUT {path}/_pages/{page}/_forms/{block}` | Standalone form hydrated by `->fill(fn (PageFormContext $ctx): array)` and validated/saved via `->rules([...])` + `->save(fn (PageFormContext $ctx, array $data): ActionOutcome)` (plus `_options/{field}` for relationship selects). When `canSave` returns `false` or `->save(...)` is omitted, every control renders read-only and the Save button is hidden. |

## Header actions and navigation badges {#header-actions-and-badges}

- **Navigation badge (`->navigationBadge($callback)`):** receives `Authenticatable $user` and returns `?int`. Positive integers render a count badge beside the sidebar item (and contribute to the parent cluster's aggregated badge when placed inside a cluster).
- **Hidden from menus (`->hiddenInNavigation()`):** omits the page from sidebar and cluster menus while keeping `{path}/{slug}` and all `canAccess` policy gates active.
- **Page header actions (`->headerAction(HeaderAction::make(...))`):** rendered in `PageHeader` with optional confirmations, required reason inputs, dialog form fields, or safe link actions (`->url(...)`). Triggering an action calls `POST {path}/_pages/{page}/_actions/{action}`, displays the returned `toast`, and refreshes tables and widgets on the page without discarding unsaved typing inside open `PageForm` blocks.

## Deny-by-default security and `Panel::check()` {#security-and-boot-checks}

Every custom-page endpoint enforces **deny-by-default** policies and **`403` before `422`** (authorization runs before reading or running `Validator` on JSON bodies, even on an empty `{}` payload):

- **Mandatory `->canAccess(...)`:** omitting `canAccess` on any `CustomPage` throws at application `boot()` in `Panel::check()`.
- **Mandatory `->canSave(...)` with `->save(...)`:** any `PageForm` with `save` but no `canSave` fails boot, and every `HeaderAction` requires `canRun(...)`.
- **Zero out-of-scope row leakage:** every `PageTable` must reference a `Resource` registered on the same panel, hides itself from `_schema` when `!Resource::canViewAny($user)`, returns `403` on direct `_tables/{block}` calls, and always scopes queries through `Resource::query($user)` (live rows only) before wrapping `->narrow(...)` in a parenthesized `WHERE` group.
- **Sensitive-field and state-tampering guards:** `Panel::check()` and `php artisan tinoleaf:check` reject credential/secret columns or fields (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …) on `PageTable` and `PageForm`, and disallow `FileUpload` and `MultiSelect::belongsToMany` on `PageForm`. At runtime, `GET _forms/{block}` projects only declared form fields and `PUT _forms/{block}` blocks writes to fields hidden or locked by `visibleWhen` / `disabledWhen` relative to the current `fill` state.
- **Slug collision prevention:** custom page slugs must match `Slug` and cannot collide with any `Resource`, `Cluster`, or reserved name (`dashboard`, `profile`, `login`, `logout`, or `_` prefix).

:::cards
- panels | Panels overview | Review all `Panel` configuration methods, navigation groups, and menu clusters.
- panels/boot-checks | Boot checks | Full list of `Panel::check()` and `php artisan tinoleaf:check` validations.
- widgets | Dashboard widgets | Build `StatsWidget`, `ChartWidget`, and `TableWidget` blocks reusable on custom pages.
- actions/custom-actions | Custom actions | Configure `HeaderAction` dialogs, confirmations, and `ActionOutcome` responses.
:::
