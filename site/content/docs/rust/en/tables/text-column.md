---
title: TextColumn
navTitle: TextColumn
groupTitle: Columns
description: Versatile text column in Rust supporting accent-insensitive search, sorting, secondary description lines, monospace formatting, copy buttons, url/download links, and relationship titles.
order: 50.1
---

`TextColumn` projects any model column as plain escaped text while supporting secondary `.description(..)` subtitles, `.mono()` typography, `.copyable()` clipboard buttons, and scoped `.belongs_to(..)` (or `.relationship(..)`) title resolution with sorting and accent-insensitive search.

:::showcase column-text

## Usage {#usage}

```rust check="Table,TextColumn,Breakpoint,make,label,searchable,sortable,mono,copyable,relationship,hide_below"
Table::new()
    .column(TextColumn::make(Product::name).label("Product").searchable().sortable())
    .column(
        TextColumn::make(Product::sku)
            .label("SKU")
            .mono()
            .copyable()
            .searchable()
            .sortable()
            .hide_below(Breakpoint::Md),
    )
    .column(
        TextColumn::make(Product::category_id)
            .label("Category")
            .relationship(Category::name)
            .hide_below(Breakpoint::Md),
    )
```

## Options {#options}

### `make` {#make}

Creates a text column bound to a typed column of model `M`.

```rust check="TextColumn,make"
TextColumn::make(Product::name)
```

### `label` {#label}

Sets the table column header and mobile card label.

```rust check="TextColumn,make,label"
TextColumn::make(Product::name).label("Product")
```

### `searchable` {#searchable}

Includes the column in `?q=` table search (accent-insensitive Vietnamese folding across SQLite, PostgreSQL, and MySQL / MariaDB). Works on both direct model columns and `.belongs_to(..)` columns pointing to a string/text column on the target resource.

```rust check="TextColumn,make,searchable"
TextColumn::make(Product::name).searchable()
```

### `sortable` {#sortable}

Whitelists the column for `?sort=<col>&dir=asc|desc` with primary-key tie-breaking (on `.belongs_to(..)` columns, null or out-of-scope rows consistently sort `NULLS LAST` across all three databases).

```rust check="TextColumn,make,sortable"
TextColumn::make(Product::name).sortable()
```

### `description` {#description}

Projects a second column on the same model and renders it as a muted second line inside the cell.

```rust check="TextColumn,make,description"
TextColumn::make(Customer::name).description(Customer::email)
```

### `mono` {#mono}

Formats cell text in `JetBrains Mono`.

```rust check="TextColumn,make,mono"
TextColumn::make(Product::sku).mono()
```

### `copyable` {#copyable}

Renders a one-click copy button beside the cell value.

```rust check="TextColumn,make,copyable"
TextColumn::make(Product::sku).copyable()
```

### `belongs_to` and `relationship` {#relationship}

Resolves a foreign-key column to the target model's title column via `.belongs_to(..)` (or its `.relationship(..)` alias), and supports chaining `.sortable()` and `.searchable()` directly on the relationship column:

{{snippet:order-table-columns}}

- **Scoped to `TargetResource` with zero row duplication:** both the accent-insensitive `?q=` `fk IN (SELECT ...)` subquery and the `?sort=` scalar subquery (`NULLS LAST` with main primary-key tie-breaking) run strictly through `TargetResource::can_view_any(user)` and `TargetResource::query(user)` (automatically excluding soft-deleted target rows). Out-of-scope or trashed target records never match `?q=` and sort as `NULL`.
- **No hidden-record side channel:** when `!TargetResource::can_view_any(user)`, `_schema` automatically emits `sortable: false` and `searchable: false` on that column, while `_rows`, `_relations`, and `_export` ignore the column in `?q=` and `?sort=` (falling back to `default_sort` / primary key instead of returning `403`).

### `hide_below` {#hide-below}

Hides the column below `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`), or `Breakpoint::Xl` (`1280 px`).

```rust check="TextColumn,Breakpoint,make,hide_below"
TextColumn::make(Product::sku).hide_below(Breakpoint::Md)
```

### `month` {#month}

For a text column that stores months as `2026-11`. Cells show `11/2026` in Vietnamese and `Nov 2026` in English, while sorting and CSV exports keep the stored value. `MonthFilter` adds a month picker for the same column, sent as `?filter[<column>]=2026-11`:

```rust check="Table,TextColumn,month,sortable,MonthFilter,make,label"
Table::new()
    .column(TextColumn::make(Payslip::month).label("Month").month().sortable())
    .filter(MonthFilter::make(Payslip::month).label("Month"))
```

`.month()` cannot be combined with `.relationship(..)`, `.editable()`, or `.mask*(..)`; `Panel::check()` refuses it.

### `limit` {#limit}

Truncates the rendered cell text to `n` characters (`1..=500`, enforced at boot by `Panel::check`) with the full text available on hover or focus. The server always sends the full untruncated text in `_rows`, `TableWidget`, and CSV exports.

{{snippet:order-note-limit}}

### `lines` {#lines}

For a column that must be read in full, such as the content of a bank transfer: from the `md` breakpoint up, the text wraps by words onto at most that many lines (`2` to `4`), then ends in "…" with the full text on hover, tap, or focus. Without it a text column keeps to one line. On phones, row cards always show the whole text. `Panel::check` refuses `.lines(n)` outside this range.

```rust check="TextColumn,make,label,lines"
TextColumn::make(Payment::content).label("Content").lines(2)
```

### `min_width` {#min-width}

Keeps the text at least that many pixels wide in a table (`80` to `600`), without the tile or image before it. A long `description`, such as an email address under a name, does not widen its column by itself: give the column the width that line needs. The cards of a phone ignore it. `Panel::check` refuses `.min_width(px)` outside this range.

```rust check="TextColumn,make,description,min_width"
TextColumn::make(Member::name).description(Member::email).min_width(280)
```

### `url` and `download` {#url}

Turns each cell into a plain browser `<a href>` link that bypasses the SPA router (including paths with `_` segments such as `/admin/_files/...`). Chain `.download()` to add the `download` attribute and download icon (`Panel::check` refuses `.download()` without `.url(..)`). Works uniformly across `_rows`, relation managers, and `TableWidget` via `Row._urls`; CSV exports continue to output plain cell text without URLs.

{{snippet:order-code-link}}

**Safe URL rules** (checked on the server before sending and re-checked by the renderer):

- must start with `/` and the second character must not be `/` (rejects `//host`, `http://`, `javascript:`);
- must contain no `\`, whitespace, or control characters;
- at most `2048` characters long.

Unsafe URLs or `None` are omitted from `_urls` (the cell renders as plain text) and the server logs a `warn` at most once per column per request.

### `external_url` {#external-url}

With `.url(..)`, opens a page of another site: the value becomes a link in a new tab (`rel="noopener noreferrer"`), with a small icon and words for screen readers that say it leaves the panel. A long address is cut with an ellipsis and shown in full on hover.

```rust check="TextColumn,make,label,url,external_url"
TextColumn::make(Post::link)
    .label("Article")
    .url(|post: &Post| Some(post.link.clone()))
    .external_url()
```

- Only complete `https://` addresses pass. `.external_url_with_http()` also accepts `http://`.
- `javascript:`, `data:`, a path of the app, a broken address, or one with a user name or password stays plain text. The server logs the column and the rule once per request, without the address, which may hold a password. The browser checks again.
- `.external_url()` replaces `.download()`, and stops startup when there is no `.url(..)`. CSV exports keep the text of the cell in full.

### `editable` {#editable}

Enables inline cell editing via a controlled `Popover` backed by `PATCH {path}/_records/{resource}/{key}/_cell`. The column must not carry `.belongs_to(..)` or `.url(..)`, and `Resource::form()` must contain a non-statically-disabled `TextInput` with the same name so `required`, `max_length`, `disabled_when` / `visible_when`, and `UpdateInput` rules apply automatically.

```rust check="TextColumn,make,label,editable"
TextColumn::make(Product::name).label("Product").editable()
```

### `note` {#note}

Shows a short text under each cell, computed for the record. `today` is the date in the panel's time zone, so "3 days left" is right for its users. Return `None` to show nothing. Every column type has `note`; CSV exports leave it out.

```rust check="DateColumn,make,note,CellNote,Color,Danger"
DateColumn::make(Order::due_on).note(|order: &Order, today| {
    (order.due_on < today).then(|| CellNote::new("Overdue").color(Color::Danger))
})
```

### `description_related` {#description-related}

Shows the title of another `belongs_to` record as the second line. Titles load in one query for the page. When the user may not list that resource, the line stays empty.

```rust check="TextColumn,make,relationship,description_related"
TextColumn::make(Order::customer_id)
    .relationship(Customer::name)
    .description_related(Order::company_id, Company::name)
```

### `tile` {#tile}

Puts an icon tile before each cell, on the first column of the table only. A `Hue` tells kinds apart; use a badge for a status.

```rust check="TextColumn,make,tile,Icon,Hue,Cube,Blue"
TextColumn::make(Product::name).tile(|_: &Product, _| Some((Icon::Cube, Hue::Blue)))
```

## Testing {#testing}

```rust check="get,acting_as,assert_ok"
let rows = app.get("/admin/_rows/products?q=banh&sort=name&dir=asc").acting_as(&admin).await;
rows.assert_ok();
```

:::cards
- tables/inline-editing | Inline cell editing | Controlled `Popover` workflow, `row._can.editable_columns`, and `PATCH /_cell` security.
- forms/text-input | TextInput | Single-line text input for create and edit forms.
- tables/search-and-filters | Search and filters | Accent-insensitive Vietnamese search and `sort` whitelisting.
:::
