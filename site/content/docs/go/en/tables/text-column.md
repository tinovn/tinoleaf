---
title: TextColumn
navTitle: TextColumn
groupTitle: Columns
description: Versatile text column in Go supporting accent-insensitive search, sorting, secondary Description lines, monospace formatting, copy buttons, URL/Download links, and relationship titles.
order: 50.1
---

`tinoleaf.NewTextColumn` projects any model field as plain escaped text while supporting secondary `.Description(&p.Other)` subtitles, `.Mono()` typography, `.Copyable()` clipboard buttons, `.URL(..)` / `.Download()` links, and scoped `tinoleaf.BelongsTo(..)` (or `.BelongsTo(..)` / `.Relationship(..)`) title resolution with sorting and accent-insensitive search.

:::showcase column-text

## Usage {#usage}

```go check="NewTable,NewTextColumn,Column,Label,Searchable,Sortable,Mono,Copyable,Relationship,HideBelow,BreakpointMd"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Product").Searchable().Sortable()).
	Column(
		tinoleaf.NewTextColumn(&p.SKU).
			Label("SKU").
			Mono().
			Copyable().
			Searchable().
			Sortable().
			HideBelow(schema.BreakpointMd),
	).
	Column(
		tinoleaf.NewTextColumn(&p.CategoryID).
			Label("Category").
			Relationship(func(c *models.Category) *string { return &c.Name }).
			HideBelow(schema.BreakpointMd),
	)
```

## Options {#options}

### `NewTextColumn` {#new-text-column}

Creates a text column bound to a field pointer on the model prototype `p`.

```go check="NewTextColumn"
tinoleaf.NewTextColumn(&p.Name)
```

### `Label` {#label}

Sets the table column header and mobile card label.

```go check="NewTextColumn,Label"
tinoleaf.NewTextColumn(&p.Name).Label("Product")
```

### `Searchable` {#searchable}

Includes the column in `?q=` table search (accent-insensitive Vietnamese folding on SQLite via `go/sqlitefold`, PostgreSQL, and MySQL / MariaDB). Works on both direct model fields and `BelongsTo` columns pointing to a `string` or `*string` field on the target resource.

```go check="NewTextColumn,Searchable"
tinoleaf.NewTextColumn(&p.Name).Searchable()
```

### `Sortable` {#sortable}

Whitelists the column for `?sort=<col>&dir=asc|desc` with primary-key tie-breaking (on `BelongsTo` columns, null or out-of-scope rows consistently sort `NULLS LAST` across all three databases).

```go check="NewTextColumn,Sortable"
tinoleaf.NewTextColumn(&p.Name).Sortable()
```

### `Description` {#description}

Projects a second field on the same model and renders it as a muted second line inside the cell.

```go check="NewTextColumn,Description"
tinoleaf.NewTextColumn(&c.Name).Description(&c.Email)
```

### `Mono` {#mono}

Formats cell text in `JetBrains Mono`.

```go check="NewTextColumn,Mono"
tinoleaf.NewTextColumn(&p.SKU).Mono()
```

### `Copyable` {#copyable}

Renders a one-click copy button beside the cell value.

```go check="NewTextColumn,Copyable"
tinoleaf.NewTextColumn(&p.SKU).Copyable()
```

### `BelongsTo` and `Relationship` {#relationship}

Resolves a foreign-key field to the target model's title field via `tinoleaf.BelongsTo(col, title)` (or `.BelongsTo(..)` / `.Relationship(..)`), and supports chaining `.Sortable()` and `.Searchable()` directly on the relationship column:

{{go-snippet:order-table-columns}}

- **Scoped to `TargetResource` with zero row duplication:** both the accent-insensitive `?q=` `fk IN (SELECT ...)` subquery and the `?sort=` scalar subquery (`NULLS LAST` with main primary-key tie-breaking) run strictly through the target resource's `CanViewAny` and `Query(ctx, user)` (automatically excluding soft-deleted target rows). Out-of-scope or trashed target records never match `?q=` and sort as `NULL`.
- **No hidden-record side channel:** when `!targetRes.CanViewAny(ctx, user)`, `_schema` automatically emits `sortable: false` and `searchable: false` on that column, while `_rows`, `_relations`, and `_export` ignore the column in `?q=` and `?sort=` (falling back to `DefaultSort` / primary key instead of returning `403`).

### `HideBelow` {#hide-below}

Hides the column below `schema.BreakpointMd` (`768 px`), `schema.BreakpointLg` (`1024 px`), or `schema.BreakpointXl` (`1280 px`).

```go check="NewTextColumn,HideBelow,BreakpointMd"
tinoleaf.NewTextColumn(&p.SKU).HideBelow(schema.BreakpointMd)
```

### `Limit` {#limit}

Truncates the rendered cell text to `n` characters (`1..=500`, enforced at boot by `tinoleaf.New`) with the full text available on hover or focus. The server always sends the full untruncated text in `_rows`, `TableWidget`, and CSV exports.

{{go-snippet:order-note-limit}}

### `Lines` {#lines}

For a column that must be read in full, such as the content of a bank transfer: from the `md` breakpoint up, the text wraps by words onto at most that many lines (`2` to `4`), then ends in "…" with the full text on hover, tap, or focus. Without it a text column keeps to one line. On phones, row cards always show the whole text. `tinoleaf.New` refuses `.Lines(n)` outside this range.

```go check="NewTextColumn,Label,Lines"
tinoleaf.NewTextColumn(&p.Content).Label("Content").Lines(2)
```

### `MinWidth` {#min-width}

Keeps the text at least that many pixels wide in a table (`80` to `600`), without the tile or image before it. A long `Description`, such as an email address under a name, does not widen its column by itself: give the column the width that line needs. The cards of a phone ignore it. `tinoleaf.New` refuses `.MinWidth(px)` outside this range.

```go check="NewTextColumn,Description,MinWidth"
tinoleaf.NewTextColumn(&m.Name).Description(&m.Email).MinWidth(280)
```

### `URL` and `Download` {#url-download}

Links each cell to a per-record relative path via `.URL(func(*M) string)` (return `""` to omit the link for that row), applied across `_rows`, `RelationManager` tables, and `TableWidget`. Chain `.Download()` to emit `link: "download"` (rendered as `<a href download>` with a download icon). The renderer draws a native `<a href>` that bypasses the SPA router so `_files/...` and download endpoints work directly.

{{go-snippet:order-code-link}}

- **URL rule:** must start with `/`, second character must not be `/` (blocks `//evil`), no `\`, no whitespace or control characters, and at most `2048` characters. Unsafe URLs are stripped from `_urls` by the server (logging at most one `warn` per column per request) and re-checked by the renderer.
- **Boot checks:** calling `.Download()` without `.URL(..)` or passing a callback with the wrong model type `*M` stops startup.
- **CSV export:** continues to export plain cell text only, never URLs.

### `ExternalURL` {#external-url}

With `.URL(..)`, opens a page of another site: the value becomes a link in a new tab (`rel="noopener noreferrer"`), with a small icon and words for screen readers that say it leaves the panel. A long address is cut with an ellipsis and shown in full on hover.

```go check="TextColumn,Label,URL,ExternalURL"
tinoleaf.NewTextColumn(&p.Link).
	Label("Article").
	URL(func(p *Post) string { return p.Link }).
	ExternalURL()
```

- Only complete `https://` addresses pass. `.ExternalURLWithHTTP()` also accepts `http://`.
- `javascript:`, `data:`, a path of the app, a broken address, or one with a user name or password stays plain text. The server logs the column and the rule once per request, without the address, which may hold a password. The browser checks again.
- `.ExternalURL()` replaces `.Download()`, and stops startup when there is no `.URL(..)`. CSV exports keep the text of the cell in full.

### `Editable` {#editable}

Enables inline cell editing via a controlled `Popover` backed by `PATCH {path}/_records/{resource}/{key}/_cell`. The column must not use `BelongsTo` or `.URL(..)`, and `Resource.Form` must contain a non-statically-disabled `TextInput` with the same name so `Required`, `MaxLength`, `DisabledWhen` / `VisibleWhen`, and `Update` rules apply automatically.

```go check="NewTextColumn,Label,Editable"
tinoleaf.NewTextColumn(&p.Name).Label("Product").Editable()
```

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?q=banh&sort=name&dir=asc").
	AssertOK()
```

:::cards
- tables/inline-editing | Inline cell editing | Controlled `Popover` workflow, `row._can.editable_columns`, and `PATCH /_cell` security.
- forms/text-input | TextInput | Single-line text input for Go forms.
- tables/sqlitefold | SQLite accent folding | How `go/sqlitefold` powers accent-insensitive search.
:::
