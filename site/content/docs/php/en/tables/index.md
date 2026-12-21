---
title: Tables
navTitle: Overview
sectionTitle: Tables
description: Declare list tables in PHP with fluent column builders, accent-insensitive Vietnamese search on SQLite, PostgreSQL, and MySQL, chip and ternary filters, sorting, pagination, and actions.
order: 50
---

`Resource::table(Table $table)` returns a `Table` describing columns, filters, default ordering, page size, empty-state copy, and row/bulk actions. `GET {path}/_rows/{resource}` executes the query scoped by `Resource::query($user)` on each request.

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Table,ImageColumn,TextColumn,MoneyColumn,NumberColumn,ToggleColumn,SelectFilter,TernaryFilter,SortDirection,Breakpoint,CsvExport,CsvImport"
use App\Models\Category;
use App\Policies\ProductPolicy;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Filters\TernaryFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;

public static function table(Table $table): Table
{
    return $table
        ->column(ImageColumn::make('image_path')->label('Image'))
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
        ->deleteAction()
        ->restoreAction()
        ->forceDeleteAction()
        ->bulkDeleteAction()
        ->bulkRestoreAction()
        ->bulkForceDeleteAction()
        ->exportCsv(
            CsvExport::make()
                ->filename('san-pham.csv')
                ->canExport([ProductPolicy::class, 'viewAny']),
        )
        ->importCsv(
            CsvImport::make()
                ->canImport([ProductPolicy::class, 'create'])
                ->column('name', 'Name', true)
                ->column('sku', 'SKU', true)
                ->column('category_id', 'Category ID', true)
                ->column('price', 'Price (VND)', true)
                ->column('stock', 'Stock', false),
        );
}
```

:::preview table

## Table component library {#component-library}

:::gallery tables

## Table-level methods {#table-methods}

| Method | Purpose |
| --- | --- |
| `->column(..)` / `->columns([...])` | Appends `TextColumn`, `MoneyColumn`, `NumberColumn`, `BadgeColumn`, `ToggleColumn`, `DateColumn`, or `ImageColumn` |
| `->filter(..)` / `->filters([...])` | Adds `SelectFilter` (dropdown or `->chips()`) or `TernaryFilter` above the table |
| `->defaultSort($col, $dir)` | Initial sort column and `SortDirection::Asc` / `SortDirection::Desc` (defaults to primary key descending) |
| `->reorderable($col)` | Enables drag-and-drop and keyboard row reordering, writing `1..n` to an integer column and sorting by it by default |
| `->beforeReorder($fn)` | Hook called inside the `_reorder` transaction with a `Collection` of records in the requested order; throw `ValidationException` for `422` |
| `->perPage($n)` | Default page size from `{10, 25, 50, 100}` (default `25`, checked at boot) |
| `->emptyState($title, $desc)` | Custom heading and subtitle when no rows match |
| `->emptyAction($label, $url)` | Primary link button below the empty-state description (static relative URL, `1..60` character label; requires `emptyState`) |
| `->viewAction()`, `->editAction()`, `->deleteAction()` | Enables row view (`Policy::view`), edit (`Policy::update`), and single-row delete (`Policy::delete`) buttons |
| `->bulkDeleteAction()` | Enables multi-row transactional deletion (`Policy::delete` per row) |
| `->exportCsv(..)` | Enables CSV export in the page header and bulk toolbar via `CsvExport` (mandatory `canExport`) |
| `->importCsv(..)` | Enables the CSV import dialog with template download and row validation via `CsvImport` (mandatory `canImport`) |

## Empty-state action button (`emptyAction`) {#empty-state-action}

Attach a primary link button (native `<a href>` loading the full page) below the empty-state description when a table has no data. The renderer displays the button only when the table is **genuinely empty** (no search text, no active filter value, and not in trash mode).

### Static URL on a resource table (`Table::emptyAction`) {#empty-action-table}

```php check="Table,column,TextColumn,label,emptyState,emptyAction"
Table::make()
    ->column(TextColumn::make('name')->label('Name'))
    ->emptyState('No categories yet', 'Create your first category to group products.')
    ->emptyAction('Create category', '/admin/categories/create');
```

### Per-parent URL on a relation table (`RelationManager::emptyAction`) {#empty-action-relation}

On `HasManyRelation` or `BelongsToManyRelation`, use `->emptyAction($label, fn (Model $parent): ?string)` to compute the URL from the loaded parent record on both edit and view pages. In the PHP Shop example, the product **Tags** relation links to the tags list:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="BelongsToManyRelation,Table,TextColumn,SortDirection,title,table,column,label,searchable,sortable,defaultSort,emptyState,emptyAction"
BelongsToManyRelation::make('tags', 'tags', TagResource::class, 'name')
    ->title('Tags')
    ->table(static fn (Table $t): Table => $t
        ->column(TextColumn::make('name')->label('Name')->searchable()->sortable())
        ->defaultSort('name', SortDirection::Asc)
        ->emptyState('No tags assigned', 'Attach tags to filter products faster.'))
    ->emptyAction('Browse tags', static fn (): string => '/admin/tags');
```

- **Overrides static table buttons:** if the relation's table also sets `Table::emptyAction`, the relation's dynamic `->emptyAction` overrides it; returning `''` or `null` omits the button completely (including any static button).
- **URL safety and warnings:** URLs follow the shared safe relative URL rule (starts with `/`, not `//`, no `\`, no whitespace or control characters, at most `2048` characters). An unsafe URL returned by the closure drops the button and logs one `warn`.
- **Boot checks:** fails startup if any table (resource or relation) sets `emptyAction` without `emptyState`, uses an empty label or one over `60` characters, or gives a static URL violating the URL rule.

## Drag-and-drop row reordering (`reorderable` & `beforeReorder`) {#reorderable}

Call `->reorderable('position')` on an integer column to enable drag handles, move-up/move-down buttons, and keyboard reordering. When the URL has no `sort` query parameter, `GET {path}/_rows/{resource}` defaults to sorting by the order column ascending, then primary key ascending:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/CategoryResource.php" check="Table,TextColumn,column,label,searchable,sortable,mono,reorderable,editAction,deleteAction"
Table::make()
    ->column(TextColumn::make('name')->label('Category')->searchable()->sortable())
    ->column(TextColumn::make('slug')->label('Slug')->mono()->searchable()->sortable())
    ->reorderable('position')
    ->editAction()
    ->deleteAction();
```

Attach `->beforeReorder(fn (Authenticatable $user, Collection $records): void)` to enforce business rules on the requested order before positions are saved. Throwing `ValidationException` rolls back the transaction and returns `422`:

```php check="Table,column,TextColumn,reorderable,beforeReorder"
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Validation\ValidationException;

Table::make()
    ->column(TextColumn::make('name'))
    ->reorderable('position')
    ->beforeReorder(static function (Authenticatable $user, Collection $records): void {
        if ($records->isNotEmpty() && $records->first()->slug === 'archive') {
            throw ValidationException::withMessages([
                'keys' => ['The archive category cannot be placed first.'],
            ]);
        }
    });
```

### Server rules for `POST {path}/_records/{resource}/_reorder` {#reorder-contract}

- Tables without `->reorderable(..)` return `404`.
- `Policy::viewAny` runs before body validation (`403` before `422`), and `Policy::update` is checked for every record in scope (`403` if even one row is denied).
- The `{"keys": [...]}` body must list `1..200` distinct keys matching **every** live record in `Resource::query($user)` (excluding trashed rows); a mismatch returns `422` (`"The list has changed; reload the page."`).
- Positions `1..n` are written in a single `DB::transaction`, returning `204`.

:::cards
- tables/columns | Columns | Configure all seven PHP column types, secondary `->description(..)` lines, badges, and breakpoints.
- tables/search-and-filters | Search and filters | Enable accent-insensitive Vietnamese search across SQLite, PostgreSQL, and MySQL, plus relationship filters, chips, and sorting.
- guides/databases-and-search | Databases and search | Inspect dialect-specific folding SQL and add indexes for large tables.
- tables/sqlitefold | SqliteFold and Fold | Learn how `Tinoleaf\Search\SqliteFold` and `Fold` accelerate Vietnamese search on SQLite.
- actions | Actions | Understand row `_can` flags and transactional `bulk_delete`.
- actions/exports-and-imports | Exports and imports (CSV) | Configure `CsvExport` and `CsvImport` on `Table` with mandatory callbacks.
:::
