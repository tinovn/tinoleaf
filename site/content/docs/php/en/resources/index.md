---
title: Resources
navTitle: Overview
sectionTitle: Resources
description: A Tinoleaf\Resource subclass turns an Eloquent model into list, create, edit, and view pages guarded on every read and write by query($user) and a Laravel Policy.
order: 30
---

A `Tinoleaf\Resource` subclass connects an Eloquent model to your admin panel. Declare `table()`, `form()`, `infolist()`, `rules()`, and `query($user)` in one class: Tinoleaf exposes the list, view, create, edit, delete, bulk-action, and relationship endpoints and renders them with Tino Design System v2.

## A complete resource in one class {#resource-in-one-class}

Here is `ProductResource` from `php/examples/shop`, combining table columns, filters, a sectioned form, infolist, actions, relations, row scoping, and Laravel `Validator` rules:

{{php-snippet:product-resource}}

## Pages generated from a resource {#generated-pages}

Registering `->resource(ProductResource::class)` on `/admin` creates four screens and their backing JSON endpoints:

| Screen | Browser URL | Declaration | Backing JSON endpoints |
| --- | --- | --- | --- |
| List page | `/admin/products` | `Resource::table()` | `GET _schema?page=products`, `GET _rows/products`, `POST _action/products/bulk_delete` |
| View page | `/admin/orders/{key}` | `Resource::infolist()` + `viewAction()` | `GET _schema?page=orders/{key}`, `GET _infolist/orders/{key}` |
| Create page | `/admin/products/create` | `Resource::form()` + `Policy::create` | `GET _schema?page=products/create`, `GET _options/products/{field}`, `POST _records/products` |
| Edit page | `/admin/products/{key}/edit` | `Resource::form()` + `Policy::update` / `Policy::delete` | `GET _schema?page=products/{key}/edit`, `GET _records/products/{key}`, `PATCH` / `DELETE _records/products/{key}` |

> [!NOTE]
> Read-only view pages activate when the resource declares a non-empty `infolist()` and calls `->viewAction()` on the table. Otherwise clicking a row opens the edit page directly.

## Guarded on every read and write {#guarded-reads-writes}

1. **Row scoping (`Resource::query($user)`):** an `abstract` method required on every `Resource`. Lists, key lookups, bulk actions, custom actions, table widgets, relationship titles, and `_options` all read through `query($user)`. Out-of-scope records return `404`.
2. **Deny-by-default Laravel Policies:** Tinoleaf resolves `$policy` or `Gate::getPolicyFor($model)` and requires all five methods (`viewAny`, `view`, `create`, `update`, `delete`) at `boot()`. Policy checks always run before `Validator` (`403` before `422`).
3. **Transactional Eloquent writes with post-write scope checks:** `createRecord()` and `updateRecord()` accept only declared form fields validated by `rules()`, check relationship targets against the target resource's `query($user)` + `viewAny`, and roll back with `403` if a write moves the record outside `query($user)`.

## Guides {#guides}

:::cards
- resources/creating-resources | Creating resources | Generate with `php artisan make:tinoleaf-resource --generate`, sensitive column filtering, and panel registration.
- resources/list-page | List page | Column projection, scoped relationship titles, sorting, pagination, and empty states.
- resources/create-and-edit-pages | Create and edit pages | `rules()`, partial `PATCH` updates, `mutateFormDataBefore*`, and custom `deleteRecord()`.
- resources/view-page | View page | `infolist()`, `viewAction()`, `_infolist`, and `Policy::view` checks.
- resources/relation-managers | Relation managers | `HasManyRelation` and `BelongsToManyRelation` inside `relations()`.
- resources/authorization | Resource authorization | Five required Policy methods, soft-delete methods, and per-row `_can` flags.
- resources/scoping | Row scoping | Enforcing `Resource::query($user)` across reads, options, bulk actions, and writes.
- resources/navigation-and-labels | Navigation and labels | `$slug` rules, canonical keys, 48 icons, navigation groups, and `navigationBadge()`.
- navigation/global-search | Global search (⌘K) | `globallySearchableColumns()` and `globalSearchSubtitle()`.
:::

## `Tinoleaf\Resource` reference {#class-reference}

| Property / Method | Type | Purpose |
| --- | --- | --- |
| `$model` | `class-string<Model>` | Bound Eloquent model class (required) |
| `$slug`, `$icon` | `?string`, `Icon` | URL segment (`a-z`, `0-9`, `-`; defaults to plural kebab model name) and two-tone icon |
| `$label`, `$pluralLabel` | `string` | Singular and plural labels |
| `$hiddenInNavigation` | `bool` | Hides from sidebar navigation while keeping routes, search, and relations active |
| `$policy` | `?class-string` | Explicit Policy override when multiple panels share one Eloquent model |
| `query(Authenticatable $user)` | `Builder` | Mandatory row scope applied to all reads and writes |
| `table(Table $table)` / `form(Form $form)` / `infolist(Infolist $infolist)` | `Table` / `Form` / `Infolist` | Table, form, and read-only view declarations |
| `rules(?Model $record = null)` | `array` | Shared Laravel `Validator` rules (`updateRules()` prepends `'sometimes'` to top-level keys on `PATCH`) |
| `mutateFormDataBeforeCreate` / `mutateFormDataBeforeSave` | `array` | Transform validated form data before Eloquent persistence |
| `createRecord` / `updateRecord` / `deleteRecord` | `Model` / `void` | Customize Eloquent persistence while keeping observers, casts, and events |
| `headerActions()` | `list<Action>` | Single-record actions in edit and view page headers |
| `relations()` | `list<RelationManager>` | `HasManyRelation` and `BelongsToManyRelation` managers shown below edit/view pages |
| `navigationBadge(Authenticatable $user)` | `?int` | Live numeric badge beside the sidebar item (`null` hides it) |
| `globallySearchableColumns()` / `globalSearchSubtitle(Model $record)` | `list<string>` / `?string` | Panel-wide `⌘K` search configuration |
| `softDeleteColumn()` | `?string` | Detects `SoftDeletes` on `$model` and returns the `deleted_at` column name |
