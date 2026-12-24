---
title: Resources
navTitle: Overview
sectionTitle: Resources
description: A resource turns one model into a list page, a create form, and an edit form, guarded on every read and write by row scoping and five required permissions.
order: 30
---

A resource connects one application model to the admin panel. Instead of writing controllers, routes, serializers, and React views by hand, you implement the `Resource` trait once: Tinoleaf serves the list, create, edit, delete, bulk-delete, and relationship option endpoints and draws them with Tino Design System v2.

## One resource in one block {#one-resource}

Here is the complete `ProductResource` from `examples/shop`, including its table, two-section form, row query, five policy checks, and persistence methods:

{{snippet:product-resource}}

## Typed models and compile-time columns {#typed-models}

Every builder on a resource is parameterized by `Self::Model`:

- `Table<Product>` and `Form<Product>` accept only columns belonging to `Product`, such as `TextColumn::make(Product::name)` or `MoneyInput::make(Product::price)`.
- Value trait bounds (`TextValue`, `NumberValue`, `IntegerValue`, `BoolValue`, `TemporalValue`) ensure column and input types match the model's Rust types—a `MoneyColumn` on a `String` field or a `Toggle` on an `i64` field fails `cargo build`.
- `belongs_to` links such as `.relationship(Category::name)` resolve titles and choices through the target model's own resource (`CategoryResource`), which `Panel::check` verifies at startup.

## What pages come from where {#pages-generated}

Registering `.resource::<ProductResource>()` on a panel mounted at `/admin` creates three UI routes and their backing JSON endpoints:

| Screen | Browser URL | Declaration | Backing endpoints |
| --- | --- | --- | --- |
| List page | `/admin/products` | `Resource::table` | `GET _schema?page=products`, `GET _rows/products`, `POST _action/products/bulk_delete` |
| View page | `/admin/orders/{key}` | `Resource::infolist` + `ViewAction` | `GET _schema?page=orders/{key}`, `GET _infolist/orders/{key}` |
| Create page | `/admin/products/create` | `Resource::form` + `CreateInput` + `create` | `GET _schema?page=products/create`, `GET _options/products/{field}`, `POST _records/products` |
| Edit page | `/admin/products/{key}/edit` | `Resource::form` + `UpdateInput` + `update` / `delete` | `GET _schema?page=products/{key}/edit`, `GET _records/products/{key}`, `PATCH` / `DELETE _records/products/{key}` |

> [!NOTE]
> The read-only record view page is enabled when a resource defines `Resource::infolist` and attaches `ViewAction` to its table. Resources without an `infolist` keep direct navigation to the edit page.

## Guarded on every read and write {#guarded-everywhere}

No endpoint trusts the browser interface:

1. **Row scoping (`query(user)`):** every list query, key lookup, bulk delete, table widget, relationship title, and `_options` search loads records exclusively through `R::query(user)`. Any key outside the scope returns `404`.
2. **Five explicit permissions:** `can_view_any`, `can_view`, `can_create`, `can_update`, and `can_delete` have no default implementations. Generated policies return `false` until you open them, and permissions are always checked before input validation (`403` before `422`).
3. **Typed write inputs and scope rollback:** writes deserialize into `CreateInput` or `UpdateInput` (preventing mass assignment), verify selected relationship IDs against the target resource's `query(user)` + `can_view_any`, and roll back the database transaction with `403` if a write moves the record outside `R::query(user)`.

## Resource guides {#guides}

:::cards
- resources/creating-resources | Creating a resource | Scaffold with `make:tinoleaf-resource --generate`, exclude sensitive fields, and register in `Panel`.
- resources/list-page | List page | Row projection, relationship titles, sorting, pagination, and empty states.
- resources/create-and-edit-pages | Create and edit pages | `CreateInput`, partial `PATCH` updates with `Sometimes<T>`, and custom `create`/`update`/`delete` logic.
- resources/view-page | View page | Read-only `Infolist`, `ViewAction`, `_infolist` projection, and `can_view` enforcement.
- resources/relation-managers | Relation managers | Declare `RelationManager::has_many` and `belongs_to_many` below edit and view pages.
- resources/authorization | Authorization | All five policy methods, authorization-before-validation ordering, and per-row `_can` flags.
- resources/scoping | Row scoping | Enforcing `query(user)` across reads, relationship options, bulk deletes, and write transactions.
- resources/navigation-and-labels | Labels, URLs and menu badges | Slugs, canonical record keys, 48 two-layer icons, menu groups, and live `navigation_badge` counts.
- navigation/global-search | Global search (⌘K) | Declare `globally_searchable_columns`, `global_search_subtitle`, and Topbar quick search.
:::

## Trait reference {#trait-reference}

| Item on `Resource` | Kind | Purpose |
| --- | --- | --- |
| `Model`, `User` | Associated types | ORM model (`Model + Serialize`) and panel user type matching `Panel<U>` |
| `CreateInput`, `UpdateInput` | Associated types | Validated request payloads (`DeserializeOwned + ValidatesRequest`) |
| `SLUG`, `ICON` | Constants | URL segment (`lowercase`, digits, `-`) and two-layer sidebar `Icon` |
| `label()`, `plural_label()` | Functions | Singular and plural display names (for buttons, titles, and menu items) |
| `table(..)`, `form(..)` | Functions | Declarative `Table<Self::Model>` and `Form<Self::Model>` builders |
| `infolist(..)` | Optional fn | Declarative `Infolist<Self::Model>` for the read-only view page (empty by default) |
| `globally_searchable_columns()` | Optional fn | String columns `&'static [Column<Self::Model, String>]` indexed by panel-wide `⌘K` global search (`&[]` by default) |
| `global_search_subtitle(record)` | Optional fn | Secondary `Option<String>` line shown below the record title in `⌘K` hits (`None` by default) |
| `record_title()` | Optional fn | What names a record; by default the first table column a person can read |
| `query(user)` | Function | `Builder<Self::Model>` scoping every read and write for `user` |
| `can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete` | Functions | Required server-side authorization checks (no permissive defaults) |
| `create`, `update`, `delete` | Async functions | Model persistence hooks preserving ORM events and timestamps |
| `navigation_badge(user)` | Optional async fn | Optional live counter displayed beside the menu item (`Ok(None)` by default) |
| `navigation_badge_color(user)` | Optional fn | Color of that counter (`None` by default; since `0.4`) |
| `relations()` | Optional fn | `Vec<RelationManager<Self::Model, Self::User>>` rendered below edit and view pages (empty by default) |

## The name of a record {#record-title}

View and edit pages, breadcrumbs, the browser tab, delete dialogs, row labels, and global search all call a record by the same name. By default it is the first table column a person can read: text, a date in the panel's language, a badge label, or the title of a related record. A UUID or ULID is never shown; a record with nothing readable is called by its resource alone.

When no single column is enough, declare the parts:

```rust check="Resource,RecordTitle,record_title"
fn record_title() -> RecordTitle<DailyReport> {
    RecordTitle::new()
        .related(DailyReport::person_id, Person::name)
        .column(DailyReport::day)
}
```

This gives "Ha Tran, 21 Dec 2026". Empty parts are left out. A related title appears only to users who may see that record in its own resource, and a masked column stays masked.
