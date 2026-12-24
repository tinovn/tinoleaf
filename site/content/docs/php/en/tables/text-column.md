---
title: TextColumn
navTitle: TextColumn
groupTitle: Columns
description: Versatile text column in PHP supporting accent-insensitive search, sorting, secondary description lines, monospace formatting, copy buttons, url/download links, and relationship titles.
order: 50.1
---

`TextColumn::make($column)` projects any Eloquent model column as plain escaped text while supporting secondary `->description($otherColumn)` subtitles, `->mono()` typography, `->copyable()` clipboard buttons, `->limit($chars)` truncation, `->url(..)` / `->download()` links, and scoped `->belongsTo(..)` (or `->relationship(..)`) title resolution with sorting and accent-insensitive search.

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

Includes the column in `?q=` table search (accent-insensitive Vietnamese folding on SQLite via `Tinoleaf\Search\SqliteFold`, PostgreSQL, and MySQL / MariaDB). Works on both direct model columns and `->belongsTo(..)` columns pointing to a string/text column on the target resource.

```php check="TextColumn,searchable"
TextColumn::make('name')->searchable();
```

### `sortable` {#sortable}

Whitelists the column for `?sort=<col>&dir=asc|desc` with primary-key tie-breaking (on `->belongsTo(..)` columns, null or out-of-scope rows consistently sort `NULLS LAST` across all three databases).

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

### `belongsTo` and `relationship` {#relationship}

Resolves a foreign-key column to the target model's title column via `->belongsTo($modelOrRelation, $titleColumn = 'name')` (or its `->relationship(..)` alias), and supports chaining `->sortable()` and `->searchable()` directly on the relationship column:

{{php-snippet:order-table-columns}}

- **Scoped to `TargetResource` with zero row duplication:** both the accent-insensitive `?q=` `fk IN (SELECT ...)` subquery and the `?sort=` scalar subquery (`NULLS LAST` with main primary-key tie-breaking) run strictly through the target resource's `Policy::viewAny` and `TargetResource::query($user)` (automatically excluding soft-deleted target rows). Out-of-scope or trashed target records never match `?q=` and sort as `NULL`.
- **No hidden-record side channel:** when the current user lacks `viewAny` on the target resource, `_schema` automatically emits `sortable: false` and `searchable: false` on that column, while `_rows`, `_relations`, and `_export` ignore the column in `?q=` and `?sort=` (falling back to `defaultSort` / primary key instead of returning `403`).

### `hideBelow` {#hide-below}

Hides the column below `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`), or `Breakpoint::Xl` (`1280 px`).

```php check="TextColumn,hideBelow,Breakpoint"
TextColumn::make('sku')->hideBelow(Breakpoint::Md);
```

### `limit` {#limit}

Truncates the rendered cell text to `$chars` characters (`1..500`, enforced at boot by `Panel::check()`) with the full text available on hover or focus. The server always sends the full untruncated text in `_rows`, `TableWidget`, and CSV exports.

{{php-snippet:order-note-limit}}

### `lines` {#lines}

For a column that must be read in full, such as the content of a bank transfer: from the `md` breakpoint up, the text wraps by words onto at most that many lines (`2` to `4`), then ends in "…" with the full text on hover, tap, or focus. Without it a text column keeps to one line. On phones, row cards always show the whole text. `Panel::check()` refuses `->lines($n)` outside this range.

```php check="TextColumn,make,label,lines"
TextColumn::make('content')->label('Content')->lines(2)
```

### `minWidth` {#min-width}

Keeps the text at least that many pixels wide in a table (`80` to `600`), without the tile or image before it. A long `description`, such as an email address under a name, does not widen its column by itself: give the column the width that line needs. The cards of a phone ignore it. `Panel::check()` refuses `->minWidth($px)` outside this range.

```php check="TextColumn,make,description,minWidth"
TextColumn::make('name')->description('email')->minWidth(280)
```

### `url` and `download` {#url-download}

Links each cell to a per-record relative path via `->url(fn (Model $record): ?string)` (return `''` or `null` to omit the link for that row), applied across `_rows`, `RelationManager` tables, and `TableWidget`. Chain `->download()` to emit `link: "download"` (rendered as `<a href download>` with a download icon). The renderer draws a native `<a href>` that bypasses the SPA router so `_files/...` and download endpoints work directly.

{{php-snippet:order-code-link}}

- **URL rule:** must start with `/`, second character must not be `/` (blocks `//evil`), no `\`, no whitespace or control characters, and at most `2048` characters. Unsafe URLs are stripped from `_urls` by the server (logging at most one `warn` per column per request) and re-checked by the renderer.
- **Boot checks:** calling `->download()` without `->url(..)` stops startup in `Panel::check()`.
- **CSV export:** continues to export plain cell text only, never URLs.

### `externalUrl` {#external-url}

With `->url(..)`, opens a page of another site: the value becomes a link in a new tab (`rel="noopener noreferrer"`), with a small icon and words for screen readers that say it leaves the panel. A long address is cut with an ellipsis and shown in full on hover.

```php check="TextColumn,label,url,externalUrl"
TextColumn::make('link')
    ->label('Article')
    ->url(fn (Post $post): string => $post->link)
    ->externalUrl();
```

- Only complete `https://` addresses pass. `->externalUrlWithHttp()` also accepts `http://`.
- `javascript:`, `data:`, a path of the app, a broken address, or one with a user name or password stays plain text. The server logs the column and the rule once per request, without the address, which may hold a password. The browser checks again.
- `->externalUrl()` replaces `->download()`, and stops startup when there is no `->url(..)`. CSV exports keep the text of the cell in full.

### `editable` {#editable}

Enables inline cell editing via a controlled `Popover` backed by `PATCH {path}/_records/{resource}/{key}/_cell`. The column must not use `->belongsTo(..)` or `->url(..)`, and `Resource::form()` must contain a non-statically-disabled `TextInput` with the same name so `required`, `maxLength`, `disabledWhen` / `visibleWhen`, and `Resource::rules($record)` apply automatically.

```php check="TextColumn,label,editable"
TextColumn::make('name')->label('Product')->editable();
```

## Testing {#testing}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?q=banh&sort=name&dir=asc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/inline-editing | Inline cell editing | Controlled `Popover` workflow, `row._can.editable_columns`, and `PATCH /_cell` security.
- forms/text-input | TextInput | Single-line text input for PHP forms.
- tables/sqlitefold | SqliteFold and Fold | How `Tinoleaf\Search\SqliteFold` powers accent-insensitive search.
:::
