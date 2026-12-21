---
title: List page
navTitle: List page
description: How Resource::table() projects declared columns strictly, loads scoped belongs_to titles, sorts deterministically, and paginates in Tinoleaf PHP.
order: 32
---

A resource's list page mounts at `{path}/{slug}` and loads rows from `GET {path}/_rows/{slug}` once the user passes `Policy::viewAny($user)`.

## Strict row projection {#row-projection}

Tinoleaf never serializes `$model->toArray()` directly to the browser. Each entry in `Rows.data` contains only:

- `_key`: the primary key serialized as a string (`"12"`, UUID, or ULID).
- `_can`: `{ "view": bool, "update": bool, "delete": bool }` evaluated per model via `Policy::view`, `Policy::update`, and `Policy::delete`.
- The columns declared in `Resource::table()` (plus any secondary column bound via `TextColumn::description()`).

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Table,TextColumn,MoneyColumn,NumberColumn,ToggleColumn,SelectFilter,TernaryFilter,Breakpoint,SortDirection"
public static function table(Table $table): Table
{
    return $table
        ->column(TextColumn::make('name')->label('Product')->searchable()->sortable())
        ->column(TextColumn::make('sku')->label('SKU')->mono()->searchable()->sortable()->hideBelow(Breakpoint::Md))
        ->column(TextColumn::make('category_id')->label('Category')->relationship(Category::class, 'name')->hideBelow(Breakpoint::Md))
        ->column(MoneyColumn::make('price')->label('Price')->sortable())
        ->column(NumberColumn::make('stock')->label('Stock')->suffix('pcs')->sortable())
        ->column(ToggleColumn::make('is_visible')->label('Visible'))
        ->filter(SelectFilter::make('category_id')->label('Category')->relationship(Category::class, 'name'))
        ->filter(TernaryFilter::make('is_visible')->label('Storefront')->trueLabel('Visible')->falseLabel('Hidden'))
        ->defaultSort('name', SortDirection::Asc)
        ->viewAction()
        ->editAction()
        ->deleteAction();
}
```

## Scoped `belongs_to` relationship titles {#relationship-titles}

When a column calls `->relationship(Category::class, 'name')` (or passes an Eloquent relation name), Tinoleaf populates the flat `"category.name"` cell through the target resource (`CategoryResource`):

1. If the user fails `CategoryPolicy::viewAny($user)`, the cell resolves to `null`.
2. Otherwise Tinoleaf batch-loads titles through `CategoryResource::query($user)`, preserving all row scoping on `Category`.

## Sorting, pagination, and empty states {#sorting-pagination}

- **Default sort with tie-breaker:** `->defaultSort('name', SortDirection::Asc)` sets the initial ordering (defaults to primary key descending). Sorting by any non-key column automatically appends the table-qualified primary key as a tie-breaker so pagination never duplicates or drops rows.
- **Page size:** `->perPage(25)` accepts only `{10, 25, 50, 100}` (validated at boot; out-of-range `per_page` queries fall back to the table default).
- **Empty state and action button:** `->emptyState('No products yet', 'Create your first product.')` sets empty copy; optional `->emptyAction('Browse categories', '/admin/categories')` adds a same-origin link button.

```php check="Table,SortDirection"
Table::make()
    ->defaultSort('id', SortDirection::Desc)
    ->perPage(50)
    ->emptyState('No products yet', 'Create your first product.');
```

:::cards
- tables/columns | Columns | Explore all seven PHP column builders and responsive hiding.
- tables/search-and-filters | Search and filters | Configure accent-insensitive search, filter chips, and ternary filters.
:::
