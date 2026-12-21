---
title: TextColumn
navTitle: TextColumn
groupTitle: Columns
description: Versatile text column in PHP supporting accent-insensitive search, sorting, secondary description lines, monospace formatting, copy buttons, url/download links, and relationship titles.
order: 50.1
---

`TextColumn::make($column)` projects any Eloquent model column as plain escaped text while supporting secondary `->description($otherColumn)` subtitles, `->mono()` typography, `->copyable()` clipboard buttons, `->limit($chars)` truncation, `->url(..)` / `->download()` links, and scoped `->relationship(..)` title resolution.

:::showcase column-text

## Usage {#usage}

```php check="Table,TextColumn,column,label,searchable,sortable,mono,copyable,relationship,hideBelow,Breakpoint"
Table::make()
    ->column(TextColumn::make('name')->label('Product')->searchable()->sortable())
    ->column(
        TextColumn::make('sku')
            ->label('SKU')
            ->mono()
            ->copyable()
            ->searchable()
            ->sortable()
            ->hideBelow(Breakpoint::Md),
    )
    ->column(
        TextColumn::make('category_id')
            ->label('Category')
            ->relationship(Category::class, 'name')
            ->hideBelow(Breakpoint::Md),
    );
```

## Options {#options}

### `TextColumn::make` {#make}

Creates a text column bound to a column name on the model.

```php check="TextColumn"
TextColumn::make('name');
```

### `label` {#label}

Sets the table column header and mobile card label.

```php check="TextColumn,label"
TextColumn::make('name')->label('Product');
```

### `searchable` {#searchable}

Includes the column in `?q=` table search (accent-insensitive Vietnamese folding on SQLite via `Tinoleaf\Search\SqliteFold`, PostgreSQL, and MySQL / MariaDB). Not permitted on `->relationship(..)` columns.

```php check="TextColumn,searchable"
TextColumn::make('name')->searchable();
```

### `sortable` {#sortable}

Whitelists the column for `?sort=<col>&dir=asc|desc` with primary-key tie-breaking. Not permitted on `->relationship(..)` columns.

```php check="TextColumn,sortable"
TextColumn::make('name')->sortable();
```

### `description` {#description}

Projects a second column on the same model and renders it as a muted second line inside the cell.

```php check="TextColumn,description"
TextColumn::make('name')->description('email');
```

### `mono` {#mono}

Formats cell text in `JetBrains Mono`.

```php check="TextColumn,mono"
TextColumn::make('sku')->mono();
```

### `copyable` {#copyable}

Renders a one-click copy button beside the cell value.

```php check="TextColumn,copyable"
TextColumn::make('sku')->copyable();
```

### `relationship` {#relationship}

Resolves a foreign-key column to the target model's title column via `->relationship($modelOrRelation, $titleColumn = 'name')`, scoped through the target resource's `query($user)` and `Policy::viewAny`.

```php check="TextColumn,relationship"
TextColumn::make('category_id')->relationship(Category::class, 'name');
```

### `hideBelow` {#hide-below}

Hides the column below `Breakpoint::Md` (`768 px`) or `Breakpoint::Lg` (`1024 px`).

```php check="TextColumn,hideBelow,Breakpoint"
TextColumn::make('sku')->hideBelow(Breakpoint::Md);
```

### `limit` {#limit}

Truncates the rendered cell text to `$chars` characters (`1..500`, enforced at boot by `Panel::check()`) with the full text available on hover or focus. The server always sends the full untruncated text in `_rows`, `TableWidget`, and CSV exports.

```php file="php/examples/shop/app/Tinoleaf/Warehouse/Resources/WarehouseOrderResource.php" check="TextColumn,label,limit,hideBelow,Breakpoint"
TextColumn::make('note')
    ->label('Note')
    ->limit(40)
    ->hideBelow(Breakpoint::Md);
```

### `url` and `download` {#url-download}

Links each cell to a per-record relative path via `->url(fn (Model $record): ?string)` (return `''` or `null` to omit the link for that row), applied across `_rows`, `RelationManager` tables, and `TableWidget`. Chain `->download()` to emit `link: "download"` (rendered as `<a href download>` with a download icon). The renderer draws a native `<a href>` that bypasses the SPA router so `_files/...` and download endpoints work directly.

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="TextColumn,label,mono,searchable,sortable,url"
TextColumn::make('code')
    ->label('Order')
    ->mono()
    ->searchable()
    ->sortable()
    ->url(static fn (Order $order): string => "/admin/orders/{$order->id}");
```

- **URL rule:** must start with `/`, second character must not be `/` (blocks `//evil`), no `\`, no whitespace or control characters, and at most `2048` characters. Unsafe URLs are stripped from `_urls` by the server (logging at most one `warn` per column per request) and re-checked by the renderer.
- **Boot checks:** calling `->download()` without `->url(..)` stops startup in `Panel::check()`.
- **CSV export:** continues to export plain cell text only, never URLs.

## Testing {#testing}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?q=banh&sort=name&dir=asc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- forms/text-input | TextInput | Single-line text input for PHP forms.
- tables/sqlitefold | SqliteFold and Fold | How `Tinoleaf\Search\SqliteFold` powers accent-insensitive search.
:::
