---
title: Search and filters
navTitle: Search and filters
groupTitle: Guides
description: Configure accent-insensitive Vietnamese search across SQLite, PostgreSQL, and MySQL, chip and relationship SelectFilters, TernaryFilters, and whitelist-validated sorting in PHP.
order: 52
---

Tinoleaf validates every `q`, `filter[name]`, `sort`, `dir`, and `per_page` parameter against your table's whitelist, binding all values safely and returning `422` for undeclared or invalid parameters.

## Accent-insensitive Vietnamese search {#search}

Mark any direct `TextColumn` with `->searchable()` to enable the table search input (`GET _rows/{slug}?q=...`):

- **Vietnamese folding on SQLite, PostgreSQL, and MySQL:** Tinoleaf always folds the query with `Fold::contains(Fold::fold($q))` and folds the column with the same table on every dialect via `Search::apply(...)` — `tinoleaf_fold(col)` (or nested `replace()`) on SQLite, a single `translate(lower(cast(... as text)), ...)` on PostgreSQL, and backtick-quoted nested `replace()` over `lower(cast(... as char))` on MySQL/MariaDB. Searching `banh mi` or `dak lak` matches both NFC (`Bánh mì Đắk Lắk`) and NFD (`Ba\u0301nh mi\u0300`) rows.
- **Safety and limits:** `Fold::contains` escapes `\`, `%`, and `_` on every database driver (`escape '\'` on SQLite and PostgreSQL, `escape '\\'` on MySQL/MariaDB), and `q` is capped at 100 Unicode characters (`422` if longer).
- **Relationship columns:** relationship columns (`->relationship(..)`) cannot be marked `searchable` or `sortable`. See the Databases and search guide for PostgreSQL and MySQL indexing tips.

## `SelectFilter` and `->chips()` {#select-filter}

`SelectFilter::make($column)` filters rows matching the chosen value:

- **Static options + chips:** `->option('vip', 'VIP')...->chips()` renders selectable filter chips directly above the table:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/CustomerResource.php" check="Table,TextColumn,BadgeColumn,SelectFilter,Color"
Table::make()
    ->column(TextColumn::make('name')->label('Customer')->description('email')->searchable()->sortable())
    ->column(
        BadgeColumn::make('tier')
            ->label('Tier')
            ->option('vip', 'VIP', Color::Success)
            ->option('regular', 'Regular', Color::Neutral)
    )
    ->filter(
        SelectFilter::make('tier')
            ->label('Tier')
            ->option('vip', 'VIP')
            ->option('regular', 'Regular')
            ->chips()
    );
```

- **Relationship filter:** `SelectFilter::make('category_id')->label('Category')->relationship(Category::class, 'name')` loads up to 50 choices from `_options/{resource}/{field}`, scoped by `CategoryResource::query($user)` and `Policy::viewAny`. Chain `->searchable()` to add a search input inside the dropdown.

## `TernaryFilter` for boolean columns {#ternary-filter}

`TernaryFilter::make('is_visible')` builds a three-state filter (all, `true`, or `false`) on any boolean column, with custom labels:

```php check="TernaryFilter,label,trueLabel,falseLabel"
TernaryFilter::make('is_visible')
    ->label('Storefront')
    ->trueLabel('Visible')
    ->falseLabel('Hidden');
```

## Default filters and empty parameters {#default-filters}

- Call `->default($val)` on `SelectFilter` (or `->default(bool)` on `TernaryFilter`) to emit a default value in `_schema`. When `SelectFilter` declares static `->option(..)` choices, `Panel::check()` enforces that the default belongs to those options.
- The renderer applies defaults via the URL when first opening the table; the server **never** auto-applies defaults on `_rows` or `_export`.
- When an operator clears a filter with a default, the URL sends an empty `?filter[<name>]=` — the server treats empty values as unfiltered (no `422`) for both `SelectFilter` and `TernaryFilter` on `_rows` and `_export`.

:::cards
- guides/databases-and-search | Databases and search | Configure PostgreSQL or MySQL and index Vietnamese accent-insensitive search.
- tables/sqlitefold | SqliteFold and Fold | Deep dive into `Tinoleaf\Search\SqliteFold`, `Fold`, and `Search`.
- reference/http-contract | Schema v1 and HTTP contract | Check exact `_rows` and `_options` query parameter validation rules.
:::
