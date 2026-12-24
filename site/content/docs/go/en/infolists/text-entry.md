---
title: TextEntry
navTitle: TextEntry
groupTitle: Infolist entries
description: Read-only text entry in Go supporting monospace typography, copy button, muted empty placeholder, URL/Download links, belongs_to relationship titles, and full-row span.
order: 55.1
---

`tinoleaf.NewTextEntry` displays any model struct field as escaped plain text, with optional `.Mono()` styling, a `.Copyable()` button, a muted `.Placeholder(..)` for empty or `null` values, `.URL(..)` / `.Download()` links, and Go 1.27 generic `.Relationship(..)` title resolution through the target resource's scope.

:::showcase entry-text

## Usage {#usage}

```go check="NewInfolistSection,NewTextEntry,Entry,Label,Mono,Copyable,Placeholder,Relationship,ColumnSpanFull"
tinoleaf.NewInfolistSection("Order details").
	Entry(tinoleaf.NewTextEntry(&o.Code).Label("Order code").Mono().Copyable()).
	Entry(
		tinoleaf.NewTextEntry(&o.CustomerID).
			Label("Customer").
			Relationship(func(c *models.Customer) *string { return &c.Name }).
			Placeholder("Walk-in customer"),
	).
	Entry(
		tinoleaf.NewTextEntry(&o.Code).
			Label("Note").
			Placeholder("No note").
			ColumnSpanFull(),
	)
```

## Options {#options}

### `NewTextEntry` {#new-text-entry}

Create a text entry from a prototype model field pointer (panics when `field` is `nil`).

```go check="NewTextEntry"
tinoleaf.NewTextEntry(&o.Code)
```

### `Label` {#label}

Set the display label shown beside or above the value. Defaults to a humanized form of the column name (`customer_id` → `Customer`).

```go check="NewTextEntry,Label"
tinoleaf.NewTextEntry(&o.Code).Label("Order code")
```

### `Mono` {#mono}

Render the value in `JetBrains Mono`, suited for order codes, SKUs, and phone numbers.

```go check="NewTextEntry,Mono"
tinoleaf.NewTextEntry(&o.Code).Mono()
```

### `Copyable` {#copyable}

Render an accessible copy button next to the displayed text.

```go check="NewTextEntry,Copyable"
tinoleaf.NewTextEntry(&o.Code).Copyable()
```

### `Placeholder` {#placeholder}

Set muted fallback text when the value is `null` or an empty string (default: the text of `.EmptyEntryText("Not set")` on the [panel](/docs/go/0.x/panels), or `—`).

```go check="NewTextEntry,Placeholder"
tinoleaf.NewTextEntry(&c.Phone).Placeholder("Not provided")
```

### `Relationship` {#relationship}

Resolve a foreign key to the target model's title field using a Go 1.27 generic method, queried through `Query` and `CanViewAny` of the target resource. The emitted key uses dot notation (such as `customer.name`); when access is denied or the relation is missing, the value becomes `null` and shows `Placeholder` or `—`.

```go check="NewTextEntry,Relationship"
tinoleaf.NewTextEntry(&o.CustomerID).Relationship(func(c *models.Customer) *string { return &c.Name })
```

### `URL` and `Download` {#url-download}

Links the entry to a safe relative URL via `.URL(func(*M) string)` (return `""` when the record has no link); chain `.Download()` to emit `link: "download"` (rendered as a plain `<a href download>` bypassing the SPA router, ideal for the panel's existing `_files` endpoint). The server emits resolved URLs in `InfolistRecord._urls`.

{{go-snippet:product-download-entry}}

- **URL rule:** starts with `/`, second character not `/`, no `\`, no whitespace or control characters, at most `2048` characters. Unsafe URLs are dropped from `_urls` with a single `warn` log and re-checked by the renderer.
- **Boot checks:** calling `.Download()` without `.URL(..)` or using a mismatched model type `*M` stops startup.

### `ExternalURL` {#external-url}

With `.URL(..)`, opens a page of another site: the value becomes a link in a new tab (`rel="noopener noreferrer"`), with a small icon and words for screen readers that say it leaves the panel.

```go check="TextEntry,Label,URL,ExternalURL"
tinoleaf.NewTextEntry(&p.Link).
	Label("Article").
	URL(func(p *Post) string { return p.Link }).
	ExternalURL()
```

- Only complete `https://` addresses pass. `.ExternalURLWithHTTP()` also accepts `http://`.
- `javascript:`, `data:`, a path of the app, a broken address, or one with a user name or password stays plain text. The server logs the entry and the rule once per request, without the address, which may hold a password. The browser checks again.
- `.ExternalURL()` replaces `.Download()`, and stops startup when there is no `.URL(..)`.

### `ColumnSpanFull` {#column-span-full}

Stretch the entry across all columns inside a 2- or 3-column `InfolistSection`.

```go check="NewTextEntry,ColumnSpanFull"
tinoleaf.NewTextEntry(&c.Email).ColumnSpanFull()
```

:::cards
- infolists | Infolists | Organize `NewInfolistSection` cards and `.Aside()` layouts.
- tables/text-column | TextColumn | Matching text column for Go list tables.
:::
