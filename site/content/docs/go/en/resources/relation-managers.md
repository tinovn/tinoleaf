---
title: Relation managers
navTitle: Relation managers
description: Declare NewHasMany and NewBelongsToMany in Resource.Relations for Laravel Go, isolated outside parent edit and view forms and validated at startup.
order: 33.8
---

Relation managers (`RelationOf[M, U]`) render related child records directly below a resource's **Edit** page (`{path}/{slug}/{key}/edit`) and **View** page (`{path}/{slug}/{key}`), letting operators search, paginate, create, edit, delete, attach, or detach linked records without leaving the parent record.

:::showcase relation-manager

## Declaring `NewHasMany` and `NewBelongsToMany` on `Resource` {#declaring}

Assign a slice of managers to the `Relations` field on `tinoleaf.Resource[M, U]`:

- **`tinoleaf.NewHasMany[M, C, U](name, childResource, fkSelector)`:** manages child records whose foreign key points to the parent record (for example, orders of a customer or products inside a category). Supports `.Table(..)` and `.Form(..)` for modal create and edit.
- **`tinoleaf.NewBelongsToMany[M, C, U](name, relationName, childResource, titleSelector)`:** manages records linked through a pivot table (for example, tags on a product). Uses the **Attach** dialog (`_attach-options` + `_attach`) and single or bulk **Detach** (`_detach`) without deleting the underlying records.

```go check="Resource,Relations,RelationOf,NewHasMany,Title,Icon,Table,Form,NewTable,NewForm,NewSection,NewTextColumn,NewMoneyColumn,NewBadgeColumn,NewDateColumn,NewTextInput,NewMoneyInput,ViewAction,EditAction,DeleteAction,DefaultSort,Desc,Columns,Section,Field,Required,Mono,Searchable,Sortable,Option,Label,IconClipboard,ColorWarning,ColorSuccess,ColorDanger"
Relations: []tinoleaf.RelationOf[models.Customer, models.User]{
	tinoleaf.NewHasMany[models.Customer, models.Order, models.User](
		"orders",
		ordersResource,
		func(o *models.Order) any { return &o.CustomerID },
	).
		Title("Customer orders").
		Icon(schema.IconClipboard).
		Table(func(o *models.Order) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&o.Code).Label("Order code").Mono().Searchable().Sortable()).
				Column(tinoleaf.NewMoneyColumn(&o.Total).Label("Total").Sortable()).
				Column(
					tinoleaf.NewBadgeColumn(&o.Status).
						Label("Status").
						Option("new", "Pending", schema.ColorWarning).
						Option("paid", "Paid", schema.ColorSuccess).
						Option("cancel", "Cancelled", schema.ColorDanger),
				).
				Column(tinoleaf.NewDateColumn(&o.PlacedAt).Label("Placed at").Sortable()).
				ViewAction().
				EditAction().
				DeleteAction().
				DefaultSort(&o.PlacedAt, tinoleaf.Desc)
		}).
		Form(func(o *models.Order) *tinoleaf.Form {
			// Do not include &o.CustomerID here: the server binds it to the parent record.
			return tinoleaf.NewForm().
				Columns(2).
				Section(
					tinoleaf.NewSection("Order details").
						Field(tinoleaf.NewTextInput(&o.Code).Label("Order code").Required().Mono()).
						Field(tinoleaf.NewMoneyInput(&o.Total).Label("Total").Required()),
				)
		}),
},
```

For many-to-many links (`belongs_to_many`), pass the pivot relation name on the parent model, the child resource pointer, and the title field selector for attach-option search:

```go check="Relations,RelationOf,NewBelongsToMany,Title,AllowOnView"
Relations: []tinoleaf.RelationOf[models.Product, models.User]{
	tinoleaf.NewBelongsToMany[models.Product, models.Tag, models.User](
		"tags",
		"tags",
		tagsResource,
		func(t *models.Tag) *string { return &t.Name },
	).
		Title("Product tags").
		AllowOnView(),
},
```

| Method | Default | Purpose |
| --- | --- | --- |
| `.Title(s)` | `child.PluralLabel` | Card heading or tab label |
| `.Icon(icon)` | `child.Icon` | Two-layer icon of the block while it has no rows |
| `.Table(fn)` | `child.Table` | Custom columns, filters, row actions, `.Reorderable(..)`, and `.BeforeReorder(..)` (`has_many`) |
| `.Form(fn)` | `nil` | Modal create/edit form for `has_many` (supports `VisibleWhen`, `DisabledWhen`, and `NewRepeater`) |
| `.AllowOnView()` | `false` (read-only) | Keeps write controls (`create`, `attach`, `detach`, `reorder`) enabled on the view page |
| `.HiddenOnEdit()` | `false` | Omits the relation from the edit page (`edit`) while keeping it on the view page (`view`); requires a parent `Infolist` |
| `.EmptyAction(label, fn)` | `nil` | Attaches a primary empty-state link button whose URL is computed from the parent record (`func(*M) string`, `""` hides the button); requires `EmptyState` on the table |

## View-only relations (`HiddenOnEdit`) {#view-only-relations}

To keep an edit form focused while still showing related records on the view page, call `.HiddenOnEdit()` on `NewHasMany` or `NewBelongsToMany`. Combine it with `.AllowOnView()` when operators should still create, edit, delete, or attach/detach related records from the view page — as the Go Shop does for **Customer orders**:

{{go-snippet:customer-orders-view-only}}

- The edit page (`edit`) omits the relation from `Page.relations` (and omits the `relations` key altogether when none remain).
- The view page (`view`) and all `_relations/**` endpoints remain unchanged; write permissions on the view page still follow `.AllowOnView()`.
- **Startup check:** calling `.HiddenOnEdit()` on a parent resource without an `Infolist` fails boot with fix guidance because the relation would never appear anywhere.

## Reordering `has_many` relation rows (`Reorderable` & `BeforeReorder`) {#relation-reorder}

Inside `NewHasMany`, enable `.Reorderable(&child.Position)` and an optional `.BeforeReorder(..)` hook directly on `.Table(..)`:

{{go-snippet:category-products-reorder}}

- Endpoint: `POST {path}/_relations/{resource}/{key}/{relation}/_reorder` with body `{"keys": [...]}`.
- `belongs_to_many` relations do not support reordering (`POST .../_reorder` returns `404`, and `reorderable` is stripped even if the child resource enables it on its own table).
- On the **View** page (`view`), drag handles stay off unless `.AllowOnView()` is set.
- Scope covers every live child of the parent inside `Child.Query(ctx, user)` (up to `200` rows) and requires `Parent.CanUpdate` plus `Child.CanUpdate` for each child.

## Startup validation (`Panel.check`) {#startup-validation}

`tinoleaf.New` verifies every declared relation manager before the HTTP server starts:

1. **Child resource must be registered in the same `Panel`:** omitting `.Resource(..)` for `childResource` stops startup with fix guidance so the child resource's `Query(ctx, user)` and policies guard related rows.
2. **Relation name must be a unique slug on the parent:** lowercase letters, digits, and `-`; duplicate names on the same parent resource fail boot.
3. **Parent foreign key forbidden in `has_many` forms:** including `&o.CustomerID` in `.Form(..)` fails boot because the server binds the foreign key directly from the parent route key.
4. **`HiddenOnEdit()` requires a parent `Infolist`:** hiding a relation on edit when the parent resource has no view page stops boot.
5. **Relation `.EmptyAction(..)` requires `EmptyState` and a `1..60` character label:** matching `Table.EmptyAction`, omitting `EmptyState` or supplying an empty/overlong label fails boot.

## HTTP contract and parent-before-child authorization {#http-contract}

Every route under `{path}/_relations/{resource}/{key}/{relation}/...` authorizes **parent first, child second**: `Parent.CanViewAny`, loading the parent through `Parent.Query(ctx, user)` (`404` outside scope), `Parent.CanView(parent)`, then `Child.CanViewAny` intersected with `Child.Query(ctx, user)`:

| Endpoint | Additional policy | Response |
| --- | --- | --- |
| `GET _relations/{res}/{key}/{rel}/_rows` | Parent `CanView` + child `CanViewAny` | `200 Rows` (local search, sort, `10/25/50` pagination) |
| `POST _relations/{res}/{key}/{rel}/_records` | Parent `CanUpdate` + child `CanCreate` (`has_many`) | `201 Saved` |
| `PATCH _relations/{res}/{key}/{rel}/_records/{child_key}` | Parent `CanUpdate` + child belongs to parent + child `CanUpdate` | `200 Saved` |
| `DELETE _relations/{res}/{key}/{rel}/_records/{child_key}` | Parent `CanUpdate` + child belongs to parent + child `CanDelete` | `204` |
| `POST _relations/{res}/{key}/{rel}/_reorder` | Parent `CanUpdate` + child `CanViewAny` + child `CanUpdate` per row (`has_many`) | `204` |
| `GET _relations/{res}/{key}/{rel}/_attach-options?q=` | Parent `CanUpdate` + child `CanViewAny` (`belongs_to_many`) | `200 Options` (excludes attached rows) |
| `POST _relations/{res}/{key}/{rel}/_attach` | Parent `CanUpdate` + child inside `Child.Query(ctx, user)` | `200 ActionResult` |
| `POST _relations/{res}/{key}/{rel}/_detach` | Parent `CanUpdate` (`belongs_to_many`, 1–100 keys) | `200 ActionResult` |

> [!NOTE]
> On the **View** page (`view`), the server forces read-only flags (`can.create = can.attach = can.detach = false`) unless `.AllowOnView()` is declared. Relation managers are never rendered on the **Create** page (`create`) because the parent record has no primary key yet.

## UI isolation from the parent form {#ui-isolation}

- **One relation** renders a standalone `Card` with its heading and top-right button (**Create `<child>`** for `has_many`, **Attach `<child>`** for `belongs_to_many`). **Two or more relations** group into `PageTabs` with a loaded row count pill.
- The relation section sits **outside** the parent `</form>`, and modal dialogs (`closeOnBackdrop={false}`) stop `submit` propagation so creating or editing child records never submits the parent form or discards unsaved input typed above.

:::cards
- resources/create-and-edit-pages | Create and edit pages | Parent edit forms, partial `PATCH`, and unsaved draft safeguards.
- resources/view-page | View page | Read-only infolists paired with related-records tables below.
- resources/scoping | Row scoping | How parent and child `Query(ctx, user)` scopes intersect on every query.
:::
