---
title: Relation managers
navTitle: Relation managers
description: Declare RelationManager::has_many and belongs_to_many on Rust resources, rendered below edit and view pages outside the parent form so unsaved edits stay intact.
order: 33.8
---

Relation managers (`RelationManager`) display related child records directly below a resource's **Edit** page (`{path}/{slug}/{key}/edit`) and **View** page (`{path}/{slug}/{key}`), allowing operators to search, paginate, create, edit, delete, attach, or detach linked records without leaving the parent record.

:::showcase relation-manager

## Declaring `has_many` and `belongs_to_many` on a `Resource` {#declaring}

Override `Resource::relations()` on the parent resource. Each entry converts into `RelationManager<Self::Model, Self::User>` with `.into()` (matching `ResourceAction`):

- **`RelationManager::has_many::<ChildResource>(name, fk_column)`:** manages child records whose foreign key points to the parent record (for example, orders of a customer or products inside a category). Supports `.table(..)` and `.form(..)` for inline modal create and edit.
- **`RelationManager::belongs_to_many::<ChildResource, _>(name, relation_fn, title_column)`:** manages records linked through a pivot table (for example, tags on a product). Uses the **Attach** modal (`_attach-options` + `_attach`) and single or bulk **Detach** (`_detach`) without deleting the underlying records.

```rust check="RelationManager,has_many,belongs_to_many,title,icon,table,form,allow_on_view,Table,Form,Section,TextColumn,MoneyColumn,BadgeColumn,DateColumn,TextInput,MoneyInput,ViewAction,EditAction,DeleteAction,Icon,Color,SortDirection,make,label,mono,searchable,sortable,option,action,default_sort,columns,section,field,required"
fn relations() -> Vec<RelationManager<Self::Model, Self::User>> {
    vec![
        RelationManager::has_many::<OrderResource>("orders", Order::customer_id)
            .title("Customer orders")
            .icon(Icon::Clipboard)
            .table(|t| {
                t.column(TextColumn::make(Order::code).label("Order code").mono().searchable().sortable())
                    .column(MoneyColumn::make(Order::total).label("Total").sortable())
                    .column(
                        BadgeColumn::make(Order::status)
                            .label("Status")
                            .option("new", "Pending", Color::Warning)
                            .option("paid", "Paid", Color::Success)
                            .option("cancel", "Cancelled", Color::Danger),
                    )
                    .column(DateColumn::make(Order::placed_at).label("Placed at").sortable())
                    .action(ViewAction)
                    .action(EditAction)
                    .action(DeleteAction)
                    .default_sort(Order::placed_at, SortDirection::Desc)
            })
            .form(|f| {
                // Do not include Order::customer_id here: the server binds it to the parent record.
                f.columns(2).section(
                    Section::make("Order details")
                        .field(TextInput::make(Order::code).label("Order code").required().mono())
                        .field(MoneyInput::make(Order::total).label("Total").required()),
                )
            })
            .into(),
    ]
}
```

For many-to-many links (`belongs_to_many`), pass the parent model's relation method and the child column used to search attach options:

```rust check="RelationManager,belongs_to_many,title,allow_on_view"
fn relations() -> Vec<RelationManager<Self::Model, Self::User>> {
    vec![
        RelationManager::belongs_to_many::<TagResource, _>("tags", Product::tags, Tag::name)
            .title("Product tags")
            .allow_on_view()
            .into(),
    ]
}
```

| Option | Default | Purpose |
| --- | --- | --- |
| `.title(..)` | `ChildResource::plural_label()` | Card heading or tab label |
| `.icon(..)` | `ChildResource::ICON` | Two-layer icon of the block while it has no rows |
| `.table(\|t\| ..)` | `ChildResource::table(..)` | Custom columns, filters, actions, `.reorderable(..)` / `.before_reorder(..)`, and default sort |
| `.form(\|f\| ..)` | `None` | Modal create/edit form for `has_many` (supports `Repeater`, `visible_when`, and `disabled_when`) |
| `.allow_on_view()` | `false` (read-only) | Keeps write buttons (`create`, `attach`, `detach`) enabled on the view page |
| `.hidden_on_edit()` | `false` | Omits this relation from `Page.relations` on the edit page so it appears only on the view page (requires `Resource::infolist`) |
| `.empty_action(label, fn)` | `None` | Adds a parent-aware empty-state `<a href>` link button on the relation's table (overrides any static `Table::empty_action`; requires `.empty_state(..)`) |

## View-only relations (`hidden_on_edit`) {#hidden-on-edit}

Call `.hidden_on_edit()` on a `has_many` or `belongs_to_many` builder when a relation belongs on the read-only **View** page rather than crowding the **Edit** form. Combine it with `.allow_on_view()` if operators should still create, attach, or detach related records from the view page, as in the Shop demo's customer orders relation:

{{snippet:customer-orders-view-only}}

- On the edit page (`GET {path}/_schema?page={resource}/{key}/edit`), `hidden_on_edit` relations are omitted from `Page.relations` (and the `relations` key is dropped when none remain).
- On the view page (`GET {path}/_schema?page={resource}/{key}`), the relation renders normally, and all `_relations/**` endpoints remain unchanged.
- `Panel::check` rejects `.hidden_on_edit()` when the parent resource has no `infolist` (otherwise the relation would never appear anywhere).

## Short lists, tabs, and records of the same group {#on-the-view-page}

On the view page a relation can also stand among the cards of the record (Rust version, since `0.4.2`):

```rust check="RelationManager,siblings,has_many,title,compact_aside,compact"
fn relations() -> Vec<RelationManager<Self::Model, Self::User>> {
    vec![
        RelationManager::siblings::<OrderResource>("same-customer", Order::customer_id, Order::customer_id)
            .title("Other orders of this customer")
            .compact_aside()
            .into(),
        RelationManager::has_many::<PaymentResource>("payments", Payment::order_id).compact().into(),
        RelationManager::has_many::<ItemResource>("items", Item::order_id).into(),
        RelationManager::has_many::<EventResource>("events", Event::order_id).into(),
    ]
}
```

- **`.compact()`** draws a short list below the main column, **`.compact_aside()`** in the narrow side column: the icon tile, the name, a second line with the other columns, the badge columns at the end, and the count beside the heading. The first 10 records show, then more on request. It is view only, so it does not combine with `.allow_on_view()`, and the edit page still draws the table.
- **`Infolist::relation_tabs()`** turns two or more relations drawn as tables into tabs of the page. The first tab, "Overview", holds the facts, the cards of the record, and its short lists. One relation with `.preview(..)`, or one [component of your own](#app-relation), is enough to get tabs. Without it, the tables stand below the record.
- **Tab numbers** arrive right after the page: one request counts every relation within each resource's `query(user)` and the table's default filters. A relation the user may not list has neither a tab nor a number.
- **`.preview(3)`** keeps the relation as a tab and also puts its first 3 rows (1 to 10) in the main column of the "Overview" tab, with the total and a "View all" button that opens the tab. Both share one load. It needs `relation_tabs()` and does not go with `.compact()`; `Panel::check` reports a wrong combination.
- **`RelationManager::siblings::<ChildResource>(name, parent_column, child_column)`** lists the records whose `child_column` holds what the open record has in `parent_column`, any column of the parent, not only its key. The open record is left out, an empty column has no siblings, and the list is view only: edit and delete actions are dropped, and writing to it answers `404`. `ChildResource::can_view_any` and `query(user)` apply as always.

### A tab with your own React component {#app-relation}

`RelationManager::app` puts a React component of your app among the relations, in the order of `relations()`:

```rust check="RelationManager,app,title,icon,visible"
fn relations() -> Vec<RelationManager<Self::Model, Self::User>> {
    vec![
        RelationManager::has_many::<ItemResource>("items", Item::order_id).into(),
        RelationManager::app("history", "orders.history", |order: &Order, _user: &User| json!({ "order": order.id }))
            .title("History")
            .icon(Icon::Clock)
            .visible(|_order, user| user.can_see_history())
            .into(),
    ]
}
```

- With `Infolist::relation_tabs()` it is a tab; without it, a card with a heading below the record. The edit page leaves it out.
- The component name and the props follow the rules of [`AppEntry`](/docs/rust/0.x/infolists#app-entry). The closure runs only for a record this user may view.
- **`.visible(|record, user| ..)`** decides who sees it. Anyone else gets neither the tab nor the props.
- The code of the component loads when its tab is first opened. After that it stays mounted while other tabs are open, so typed text is kept.
- In a tab the component fills the whole width and draws its own cards. To show a number on the tab, call `setCount` from its props, for example `setCount?.(items.length)`.

## Reordering `has_many` records {#reordering}

Enable drag-and-drop ordering inside a `has_many` relation by calling `.reorderable(Child::position)` (and optional `.before_reorder(..)`) inside `.table(|t| ...)`. The Shop demo orders products inside each category and rejects moving hidden products ahead of visible ones:

{{snippet:category-products-reorder}}

Reordering is available on `has_many` relations only (`belongs_to_many` relations omit `reorderable` from `_schema` and answer `404` on `_reorder`). `POST _relations/{res}/{key}/{rel}/_reorder` requires parent `can_update` and child `can_update` on every live child of the parent (`1..=200` keys) before running `before_reorder` and writing positions `1..=n` in one transaction.

## Startup validation (`Panel::check`) {#startup-validation}

`Panel::check` validates every relation manager at application boot:

1. **Child resource must be registered in the same `Panel`:** omitting `.resource::<ChildResource>()` stops startup with fix guidance so the child resource's `query(user)` and policies always guard related rows.
2. **Relation name must be a unique slug on the parent:** lowercase letters, digits, and `-`; duplicate names on the same parent resource fail boot.
3. **Parent foreign key forbidden in `has_many` forms:** including `Order::customer_id` in `.form(..)` is rejected at startup because the server binds the foreign key directly from the parent route key, preventing cross-parent reassignment.
4. **`hidden_on_edit()` requires a view page:** declaring `.hidden_on_edit()` on a parent resource with no `infolist` fails boot with guidance to add `fn infolist` or remove `.hidden_on_edit()`.
5. **Empty-state action requirements:** `.empty_action(label, ..)` (on the relation builder or via `.table(|t| t.empty_action(..))`) requires `.empty_state(..)` on the relation's table and a 1–60 character label (plus a safe relative URL when static).

## HTTP contract and parent-before-child authorization {#http-contract}

Every route under `{path}/_relations/{resource}/{key}/{relation}/...` authorizes **parent first, child second**: `ParentResource::can_view_any`, loading the parent through `ParentResource::query(user)` (`404` outside scope), `ParentResource::can_view(parent)`, then `ChildResource::can_view_any` intersected with `ChildResource::query(user)`:

| Endpoint | Additional policy | Response |
| --- | --- | --- |
| `GET _relations/{res}/{key}/{rel}/_rows` | Parent `can_view` + child `can_view_any` | `200 Rows` (local search, sort, `10/25/50` pagination) |
| `POST _relations/{res}/{key}/{rel}/_records` | Parent `can_update` + child `can_create` (`has_many`) | `201 Saved` |
| `PATCH _relations/{res}/{key}/{rel}/_records/{child_key}` | Parent `can_update` + child belongs to parent + child `can_update` | `200 Saved` |
| `DELETE _relations/{res}/{key}/{rel}/_records/{child_key}` | Parent `can_update` + child belongs to parent + child `can_delete` | `204` |
| `POST _relations/{res}/{key}/{rel}/_reorder` | Parent `can_update` + child `can_update` on every live child (`has_many`, 1–200 keys) | `204` |
| `GET _relations/{res}/{key}/{rel}/_attach-options?q=` | Parent `can_update` + child `can_view_any` (`belongs_to_many`) | `200 Options` (excludes attached rows) |
| `POST _relations/{res}/{key}/{rel}/_attach` | Parent `can_update` + child inside `Child::query(user)` | `200 ActionResult` |
| `POST _relations/{res}/{key}/{rel}/_detach` | Parent `can_update` (`belongs_to_many`, 1–100 keys) | `200 ActionResult` |

> [!NOTE]
> On the **View** page (`view`), the server forces read-only flags (`can.create = can.attach = can.detach = false`) unless `.allow_on_view()` is declared. Relation managers are never rendered on the **Create** page (`create`) because the parent record has no primary key yet.

## UI isolation from the parent form {#ui-isolation}

- **One relation** renders a standalone `Card` with its heading and top-right button (**Create `<child>`** for `has_many`, **Attach `<child>`** for `belongs_to_many`). **Two or more relations** switch via `PageTabs` with a loaded row count pill.
- The relation section sits **outside** the parent `</form>`, and modal dialogs (`closeOnBackdrop={false}`) stop `submit` event propagation. Editing or creating child rows never submits the parent form or discards unsaved input typed above.

:::cards
- resources/create-and-edit-pages | Create and edit pages | Parent edit forms, partial `PATCH`, and unsaved draft safeguards.
- resources/view-page | View page | Read-only infolists paired with related-records tables below.
- resources/scoping | Row scoping | How parent and child `query(user)` scopes intersect on every query.
:::
