---
title: TextEntry
navTitle: TextEntry
groupTitle: Infolist entries
description: Read-only text entry in Rust supporting monospace typography, copy button, muted empty placeholder, url/download links, belongs_to relationship titles, and full-row span.
order: 55.1
---

`TextEntry` displays any model column as escaped plain text (never raw HTML), with optional `.mono()` styling, a `.copyable()` button, a muted `.placeholder(..)` for empty or `null` values, and `.relationship(..)` title resolution through the target resource's scope.

:::showcase entry-text

## Usage {#usage}

```rust check="InfolistSection,TextEntry,make,entry,label,mono,copyable,placeholder,relationship,column_span_full"
InfolistSection::make("Order details")
    .entry(TextEntry::make(Order::code).label("Order code").mono().copyable())
    .entry(
        TextEntry::make(Order::customer_id)
            .label("Customer")
            .relationship(Customer::name)
            .placeholder("Walk-in customer"),
    )
    .entry(
        TextEntry::make(Order::code)
            .label("Note")
            .placeholder("No note")
            .column_span_full(),
    )
```

## Options {#options}

### `make` {#make}

Create a text entry bound to a typed column of model `M`.

```rust check="TextEntry,make"
TextEntry::make(Order::code)
```

### `label` {#label}

Set the display label shown beside or above the value. Defaults to a humanized form of the column name (`customer_id` → `Customer`).

```rust check="TextEntry,make,label"
TextEntry::make(Order::code).label("Order code")
```

### `mono` {#mono}

Render the value in `JetBrains Mono`, suited for order codes, SKUs, and phone numbers.

```rust check="TextEntry,make,mono"
TextEntry::make(Order::code).mono()
```

### `copyable` {#copyable}

Render an accessible copy button next to the displayed text.

```rust check="TextEntry,make,copyable"
TextEntry::make(Order::code).copyable()
```

### `placeholder` {#placeholder}

Set muted fallback text when the value is `null` or an empty string (default: the text of `.empty_entry_text("Not set")` on the [panel](/docs/rust/0.x/panels), or `—`).

```rust check="TextEntry,make,placeholder"
TextEntry::make(Customer::phone).placeholder("Not provided")
```

### `relationship` {#relationship}

Resolve a foreign key to the target model's title column through `TargetResource::query(user)` and `can_view_any`. The emitted key uses dot notation (such as `customer.name`); when the user cannot list the target resource or the relation is missing, the value becomes `null` and shows `placeholder` or `—`.

```rust check="TextEntry,make,relationship"
TextEntry::make(Order::customer_id).relationship(Customer::name)
```

### `display` {#display}

Sends text built on the server in place of the value, such as a masked phone number (`tinoleaf::vn_rules::mask_vn_phone`) or several columns in one line (Rust version, since `0.4.2`). The value of the column never leaves the server, and the copy button copies the text shown. `None` shows the placeholder.

```rust check="TextEntry,make,label,display"
TextEntry::make(Customer::phone)
    .label("Phone")
    .display(|customer: &Customer| Some(mask_vn_phone(&customer.phone)))
```

Startup fails when another entry or fact shows the same column, or together with `.relationship(..)`.

### `color` {#color}

Colors the value for this record. `TextEntry`, `NumberEntry`, `MoneyEntry`, and `DateEntry` have it (Rust version, since `0.4.2`). The closure receives the record and today's date in the panel's time zone, as `.note(..)` does in tables; `None` keeps the usual color. Color only draws attention, so the label or the value has to say it too.

```rust check="MoneyEntry,make,label,color,Color,Danger"
MoneyEntry::make(Customer::debt)
    .label("Owes")
    .color(|customer: &Customer, _today| (customer.debt > 0).then_some(Color::Danger))
```

### `column_span_full` {#column-span-full}

Stretch the entry across all columns inside a 2- or 3-column `InfolistSection`.

```rust check="TextEntry,make,column_span_full"
TextEntry::make(Customer::email).column_span_full()
```

### `url` and `download` {#url}

Attaches a safe relative link to a text entry on the view page (sent in `InfolistRecord._urls`, with `link: "page"` or `"download"` in `_schema`). Chain `.download()` to render `<a href download>` directly without going through the SPA router (`Panel::check` rejects `.download()` without `.url(..)`).

{{snippet:product-download-entry}}

**Safe URL rules** (same as `TextColumn`):

- must start with `/` and the second character must not be `/` (rejects `//host`, `http://`, `javascript:`);
- must contain no `\`, whitespace, or control characters;
- at most `2048` characters long.

Unsafe URLs or `None` are omitted from `_urls` (the entry renders as plain text) and the server logs a `warn` at most once per entry per request.

### `external_url` {#external-url}

With `.url(..)`, opens a page of another site: the value becomes a link in a new tab (`rel="noopener noreferrer"`), with a small icon and words for screen readers that say it leaves the panel.

```rust check="TextEntry,make,label,url,external_url"
TextEntry::make(Post::link)
    .label("Article")
    .url(|post: &Post| Some(post.link.clone()))
    .external_url()
```

- Only complete `https://` addresses pass. `.external_url_with_http()` also accepts `http://`.
- `javascript:`, `data:`, a path of the app, a broken address, or one with a user name or password stays plain text. The server logs the entry and the rule once per request, without the address, which may hold a password. The browser checks again.
- `.external_url()` replaces `.download()`, and stops startup when there is no `.url(..)`.

:::cards
- infolists | Infolists | Organize `InfolistSection` cards and `.aside()` layouts.
- tables/text-column | TextColumn | Matching text column for resource list tables.
:::
