---
title: Relation managers
navTitle: Relation managers
description: Declare HasManyRelation and BelongsToManyRelation inside Resource::relations() in Laravel PHP, isolated from the parent form and verified at boot.
order: 33.8
---

Relation managers (`Tinoleaf\Relations\RelationManager`) render related child tables directly beneath **Edit** (`{path}/{slug}/{key}/edit`) and **View** (`{path}/{slug}/{key}`) pages, letting staff search, create, update, delete, reorder, or attach/detach linked records without losing unsaved edits on the parent page.

:::showcase relation-manager

## Declare `HasManyRelation` and `BelongsToManyRelation` {#declare}

Return relation managers from `Resource::relations()`:

- **`HasManyRelation::make($name, $childResourceClass, $foreignKey)`:** manages child records referencing the parent via a foreign key (for example customer orders or category products). Supports `->table(...)` and `->form(...)` for inline create/edit modals.
- **`BelongsToManyRelation::make($name, $eloquentRelation, $childResourceClass, $titleColumn = 'name')`:** manages pivot relationships (for example product tags) with **Attach** (`_attach-options` + `_attach`) and single/bulk **Detach** (`_detach`) without deleting child records.

```php file="app/Tinoleaf/Admin/Resources/CustomerResource.php" check="HasManyRelation,Table,Form,Section,TextColumn,MoneyColumn,BadgeColumn,DateColumn,TextInput,MoneyInput,Icon,Color,SortDirection"
public static function relations(): array
{
    return [
        HasManyRelation::make('orders', OrderResource::class, 'customer_id')
            ->title('Customer orders')
            ->icon(Icon::Clipboard)
            ->table(static fn (Table $t): Table => $t
                ->column(TextColumn::make('code')->label('Order code')->mono()->searchable()->sortable())
                ->column(MoneyColumn::make('total')->label('Total')->sortable())
                ->column(
                    BadgeColumn::make('status')
                        ->label('Status')
                        ->option('new', 'Pending', Color::Warning)
                        ->option('paid', 'Paid', Color::Success)
                        ->option('cancel', 'Cancelled', Color::Danger),
                )
                ->column(DateColumn::make('placed_at')->label('Placed at')->sortable())
                ->viewAction()
                ->editAction()
                ->deleteAction()
                ->defaultSort('placed_at', SortDirection::Desc))
            ->form(static fn (Form $f): Form => $f
                // Never include 'customer_id' in the form: the server binds it to the parent record.
                ->columns(2)
                ->section(
                    Section::make('Order details')
                        ->field(TextInput::make('code')->label('Order code')->required()->mono())
                        ->field(MoneyInput::make('total')->label('Total')->required()),
                )),
    ];
}
```

For many-to-many relations, pass the Eloquent relation method name on the parent model, child resource class, and title column:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="BelongsToManyRelation,Table,TextColumn,SortDirection"
public static function relations(): array
{
    return [
        BelongsToManyRelation::make('tags', 'tags', TagResource::class, 'name')
            ->title('Product tags')
            ->table(static fn (Table $t): Table => $t
                ->column(TextColumn::make('name')->label('Name')->searchable()->sortable())
                ->defaultSort('name', SortDirection::Asc)
                ->emptyState('No tags attached', 'Attach tags to organize products.'))
            ->emptyAction('Browse tags', static fn (): string => '/admin/tags')
            ->allowOnView(),
    ];
}
```

| Method | Default | Purpose |
| --- | --- | --- |
| `->title(string $s)` | `$childResource::$pluralLabel` | Card heading or tab label |
| `->icon(Icon $icon)` | `$childResource::$icon` | Two-tone icon of the block while it has no rows |
| `->table(Closure $fn)` | `$childResource::table()` | Customize columns, filters, actions, `reorderable()`, and `beforeReorder()` (`belongs_to_many` strips `reorderable()`) |
| `->form(Closure $fn)` | `null` | Modal create/edit form for `has_many` (supports `visibleWhen`, `disabledWhen`, and `Repeater`) |
| `->allowOnView()` | `false` (read-only) | Keeps write buttons (`create`, `attach`, `detach`, `reorder`) enabled on the view page |
| `->hiddenOnEdit()` | `false` | Hides the relation on edit pages so it shows only on view pages; requires parent `infolist()` |
| `->emptyAction($label, $urlResolver)` | `null` | Empty-state link button computed from the parent model (`fn (Model $parent): ?string`); requires `emptyState()` |

## View-only relations (`hiddenOnEdit()`) {#view-only}

Call `->hiddenOnEdit()` on `HasManyRelation` or `BelongsToManyRelation` when the edit page should stay focused on the main form while related rows appear on the view page (combine with `->allowOnView()` if mutations should stay enabled there). `Panel::check()` rejects `hiddenOnEdit()` when the parent resource has no `infolist()`.

{{php-snippet:customer-orders-view-only}}

## Reordering rows inside `has_many` {#reordering}

Inside `HasManyRelation`, call `->reorderable('sort_order')` (or `'position'`) and optionally `->beforeReorder(...)` inside `->table(...)`:

{{php-snippet:category-products-reorder}}

- Endpoint: `POST {path}/_relations/{resource}/{key}/{relation}/_reorder` with body `{"keys": [...]}`.
- `BelongsToManyRelation` strips `reorderable()` automatically (`POST .../_reorder` returns `404`).
- Disabled on view pages unless `->allowOnView()` is set.
- Validates all active child rows of the parent inside `ChildResource::query($user)` (up to `200` rows), requiring `ParentPolicy::update($user, $parent)` and `ChildPolicy::update($user, $child)` for **every** row in scope.

## Boot-time validation (`Panel::check()`) {#boot-checks}

1. **Child resource must be registered in the same `Panel`:** guarantees `ChildResource::query($user)` and `ChildPolicy` govern every request.
2. **Unique slug name per parent resource:** lowercase ASCII, digits, and `-`.
3. **`has_many` forms cannot include the parent `$foreignKey` column:** the server binds the parent key unconditionally.
4. **`hiddenOnEdit()` requires a non-empty parent `infolist()`.**
5. **`emptyAction()` requires `emptyState()` and a `1..60` char label.**

## HTTP contract and parent-first authorization {#http-contract}

Every endpoint under `{path}/_relations/{resource}/{key}/{relation}/...` authorizes **parent first, child second**: `ParentPolicy::viewAny`, load parent via `ParentResource::query($user)` (`404` outside scope), `ParentPolicy::view($user, $parent)`, then `ChildPolicy::viewAny` intersected with `ChildResource::query($user)`:

| Endpoint | Additional authorization | Response |
| --- | --- | --- |
| `GET _relations/{res}/{key}/{rel}/_rows` | Parent `view` + child `viewAny` | `200 Rows` (search, sort, `10/25/50` pagination) |
| `POST _relations/{res}/{key}/{rel}/_records` | Parent `update` + child `create` (`has_many`) | `201 Saved` |
| `PATCH _relations/{res}/{key}/{rel}/_records/{child_key}` | Parent `update` + child belongs to parent + child `update` | `200 Saved` |
| `DELETE _relations/{res}/{key}/{rel}/_records/{child_key}` | Parent `update` + child belongs to parent + child `delete` | `204` |
| `POST _relations/{res}/{key}/{rel}/_reorder` | Parent `update` + child `viewAny` + child `update` on every row (`has_many`) | `204` |
| `GET _relations/{res}/{key}/{rel}/_attach-options?q=` | Parent `update` + child `viewAny` (`belongs_to_many`) | `200 Options` (already-attached rows excluded) |
| `POST _relations/{res}/{key}/{rel}/_attach` | Parent `update` + child inside `ChildResource::query($user)` | `200 ActionResult` |
| `POST _relations/{res}/{key}/{rel}/_detach` | Parent `update` (`belongs_to_many`, 1–100 keys) | `200 ActionResult` |

> [!NOTE]
> On **View** pages, the server forces `can.create = can.attach = can.detach = false` unless `->allowOnView()` is set. Relation managers never render on **Create** pages because the parent record has no primary key yet.

:::cards
- resources/create-and-edit-pages | Create and edit pages | Parent form handling and draft safety.
- resources/view-page | View page | Read-only record views paired with relation managers below.
- resources/scoping | Row scoping | How parent and child `query($user)` scopes intersect.
:::
