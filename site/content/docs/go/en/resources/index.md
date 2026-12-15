---
title: Resources
navTitle: Overview
sectionTitle: Resources
description: A resource turns one Go model into a list page, a create form, and an edit form, guarded on every read and write by Query row scoping and five required policies.
order: 30
---

A resource connects one Laravel Go model to the admin panel. You construct a `&tinoleaf.Resource[M, U]` struct once: Tinoleaf compiles its field pointers against `db.Fields` at boot, serves the list, create, edit, delete, bulk-delete, and relationship option endpoints, and renders them with Tino Design System v2.

## One resource in one block {#one-resource}

Here is the complete `Products()` resource from `go/examples/shop`, including its table, two-section form, row query, five `auth.Ability` policies, and typed `CreateWith` / `UpdateWith` handlers:

{{go-snippet:product-resource}}

## Prototype field pointers and Go 1.27 generics {#typed-models}

Inside `Table: func(p *models.Product) *tinoleaf.Table` and `Form: func(p *models.Product) *tinoleaf.Form`, Tinoleaf passes a prototype `*M` pointer:

- Every column and field builder takes a field pointer on that prototype (`tinoleaf.NewTextColumn(&p.Name)`, `tinoleaf.NewMoneyInput(&p.Price)`), resolved through `db.Fields` without `unsafe` or manual column string names.
- Generic type constraints (`TextValue`, `NumberValue`, `IntegerValue`, `BoolValue`, `TemporalValue`) catch mismatched types at `go build` time—passing `&p.Name` to `NewMoneyColumn` or `&p.Price` to `NewToggle` does not compile.
- Generic `Relationship` methods (`NewTextColumn(&p.CategoryID).Relationship(func(c *models.Category) *string { return &c.Name })`) link foreign keys to the target model's resource, verified by `tinoleaf.New` at startup.

## What pages come from where {#pages-generated}

Registering `.Resource(resources.Products())` on a panel at `/admin` creates three screens and their backing JSON endpoints:

| Screen | Browser URL | Declaration | Backing endpoints |
| --- | --- | --- | --- |
| List page | `/admin/products` | `Resource.Table` | `GET _schema?page=products`, `GET _rows/products`, `POST _action/products/bulk_delete` |
| View page | `/admin/orders/{key}` | `Resource.Infolist` + `ViewAction` | `GET _schema?page=orders/{key}`, `GET _infolist/orders/{key}` |
| Create page | `/admin/products/create` | `Resource.Form` + `CreateWith` (`Nil` disables create) | `GET _schema?page=products/create`, `GET _options/products/{field}`, `POST _records/products` |
| Edit page | `/admin/products/{key}/edit` | `Resource.Form` + `UpdateWith` / `Delete` (`Nil` `Update` disables edit) | `GET _schema?page=products/{key}/edit`, `GET _records/products/{key}`, `PATCH` / `DELETE _records/products/{key}` |

> [!NOTE]
> The read-only record view page is enabled when a resource defines `Resource.Infolist` and calls `.ViewAction()` on its table. When `Infolist` is `nil` or empty, rows continue navigating directly to the edit page.

## Guarded on every read and write {#guarded-everywhere}

Every panel request enforces three server-side invariants:

1. **Row scoping (`Query(ctx, user)`):** required on every resource (`nil` stops `laravel.New` at boot). Every list query, key lookup, bulk delete, table widget, relationship title, and `_options` search loads records exclusively through `Query(ctx, user)`. Records outside the scope answer `404`.
2. **Five required `auth.Ability[U]` policies:** `CanViewAny`, `CanView`, `CanCreate`, `CanUpdate`, and `CanDelete` must all be non-nil. Generated policies return `auth.Allow(false)`, and abilities always run before input `Rules` validation (`403` before `422`).
3. **Typed inputs and transaction rollback:** `CreateWith` and `UpdateWith` validate into typed Go structs inside a transaction, verify relationship values against the target resource's `Query(ctx, user)` + `CanViewAny`, and roll back with `403` if the saved record falls outside `Query(ctx, user)`.

## Resource guides {#guides}

:::cards
- resources/creating-resources | Creating a resource | Scaffold with `make:tinoleaf-resource --generate`, exclude sensitive fields, and register on `Panel`.
- resources/list-page | List page | Row projection, relationship titles, sorting, pagination, and empty states.
- resources/create-and-edit-pages | Create and edit pages | `CreateWith`, partial `PATCH` updates with `validation.Sometimes[T]`, and custom `Delete` logic.
- resources/view-page | View page | Read-only `Infolist`, `ViewAction`, `_infolist` projection, and `CanView` enforcement.
- resources/relation-managers | Relation managers | Declare `NewHasMany` and `NewBelongsToMany` in `Resource.Relations` below edit and view pages.
- resources/authorization | Authorization | All five `auth.Ability` policies, authorization-before-validation ordering, and per-row `_can` flags.
- resources/scoping | Row scoping | Enforcing `Query(ctx, user)` across reads, relationship options, bulk deletes, and write transactions.
- resources/navigation-and-labels | Labels, URLs and menu badges | Slugs, canonical integer/string keys, 48 two-layer icons, menu groups, and `NavigationBadge`.
- navigation/global-search | Global search (⌘K) | Declare `GlobalSearchColumns`, `GlobalSearchSubtitle`, and Topbar quick search.
:::

## Struct reference {#struct-reference}

| Field on `Resource[M, U]` | Type | Purpose |
| --- | --- | --- |
| `Slug`, `Icon` | `string`, `schema.Icon` | URL segment (`lowercase`, digits, `-`) and two-layer sidebar icon |
| `Label`, `PluralLabel` | `string` | Singular and plural display names |
| `Table`, `Form` | `func(p *M) *Table` / `*Form` | Declarative table and form builders receiving a prototype `*M` |
| `Infolist` | `func(p *M) *Infolist` | Optional declarative layout for the read-only record view page (`nil` disables the view route) |
| `GlobalSearchColumns` | `func(p *M) []any` | Optional pointers to string model fields (`string`/`*string`) indexed by `⌘K` global search (`nil` disables) |
| `GlobalSearchSubtitle` | `func(record *M) string` | Optional secondary line below the record title in `⌘K` hits (`nil` or `""` omits) |
| `Query` | `func(context.Context, *U) *model.Builder[M]` | Required row scope applied to every read and write |
| `CanViewAny`, `CanCreate` | `auth.Ability[U]` | Required resource-level policies |
| `CanView`, `CanUpdate`, `CanDelete` | `func(*M) auth.Ability[U]` | Required record-level policies |
| `Create`, `Update` | `Creator[M, U]`, `Updater[M, U]` | Built with `tinoleaf.CreateWith` and `tinoleaf.UpdateWith` (`nil` omits create or edit page) |
| `Delete` | `func(context.Context, *U, *M) error` | Optional custom delete handler (`nil` runs `model.Delete(ctx, record)`) |
| `NavigationBadge` | `func(context.Context, *U) (int64, error)` | Optional live counter beside the menu item (`nil` omits badge) |
| `Relations` | `[]RelationOf[M, U]` | `NewHasMany` and `NewBelongsToMany` managers rendered below edit and view pages |
