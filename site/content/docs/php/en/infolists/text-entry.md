---
title: TextEntry
navTitle: TextEntry
groupTitle: Infolist entries
description: Read-only text entry in PHP supporting monospace typography, copy button, muted empty placeholder, url/download links, belongs_to relationship titles, and full-row span.
order: 55.1
---

`TextEntry::make($column)` displays any Eloquent model column as escaped plain text, with optional `->mono()` styling, a `->copyable()` button, a muted `->placeholder(..)` for empty or `null` values, `->url(..)` / `->download()` links, and `->relationship(..)` title resolution through the target resource's scope.

:::showcase entry-text

## Usage {#usage}

```php check="InfolistSection,TextEntry,entry,label,mono,copyable,placeholder,relationship,columnSpanFull"
InfolistSection::make('Order details')
    ->entry(TextEntry::make('code')->label('Order code')->mono()->copyable())
    ->entry(
        TextEntry::make('customer_id')
            ->label('Customer')
            ->relationship(Customer::class, 'name')
            ->placeholder('Walk-in customer')
    )
    ->entry(
        TextEntry::make('note')
            ->label('Note')
            ->placeholder('No note')
            ->columnSpanFull()
    );
```

## Options {#options}

### `TextEntry::make` {#make}

Create a text entry from a model column name.

```php check="TextEntry"
TextEntry::make('code');
```

### `label` {#label}

Set the display label shown beside or above the value. Defaults to a humanized form of the column name (`customer_id` → `Customer`).

```php check="TextEntry,label"
TextEntry::make('code')->label('Order code');
```

### `mono` {#mono}

Render the value in `JetBrains Mono`, suited for order codes, SKUs, and phone numbers.

```php check="TextEntry,mono"
TextEntry::make('code')->mono();
```

### `copyable` {#copyable}

Render an accessible copy button next to the displayed text.

```php check="TextEntry,copyable"
TextEntry::make('code')->copyable();
```

### `placeholder` {#placeholder}

Set muted fallback text when the value is `null` or an empty string (default: the text of `->emptyEntryText('Not set')` on the [panel](/docs/php/0.x/panels), or `—`).

```php check="TextEntry,placeholder"
TextEntry::make('phone')->placeholder('Not provided');
```

### `relationship` {#relationship}

Resolve a foreign key to the target model's title column via `->relationship($modelOrRelation, $titleColumn = 'name')`, queried through `query($user)` and `Policy::viewAny` of the target resource. The emitted key uses dot notation (such as `customer.name`); when access is denied or the relation is missing, the value becomes `null` and shows `placeholder` or `—`.

```php check="TextEntry,relationship"
TextEntry::make('customer_id')->relationship(Customer::class, 'name');
```

### `url` and `download` {#url-download}

Links the entry to a safe relative URL via `->url(fn (Model $record): ?string)` (return `''` or `null` when the record has no link); chain `->download()` to emit `link: "download"` (rendered as a plain `<a href download>` bypassing the SPA router, ideal for the panel's existing `_files` endpoint). The server emits resolved URLs in `InfolistRecord._urls`.

{{php-snippet:product-download-entry}}

- **URL rule:** starts with `/`, second character not `/`, no `\`, no whitespace or control characters, at most `2048` characters. Unsafe URLs are dropped from `_urls` with a single `warn` log and re-checked by the renderer.
- **Boot checks:** calling `->download()` without `->url(..)` stops startup in `Panel::check()`.

### `externalUrl` {#external-url}

With `->url(..)`, opens a page of another site: the value becomes a link in a new tab (`rel="noopener noreferrer"`), with a small icon and words for screen readers that say it leaves the panel.

```php check="TextEntry,label,url,externalUrl"
TextEntry::make('link')
    ->label('Article')
    ->url(fn (Post $post): string => $post->link)
    ->externalUrl();
```

- Only complete `https://` addresses pass. `->externalUrlWithHttp()` also accepts `http://`.
- `javascript:`, `data:`, a path of the app, a broken address, or one with a user name or password stays plain text. The server logs the entry and the rule once per request, without the address, which may hold a password. The browser checks again.
- `->externalUrl()` replaces `->download()`, and stops startup when there is no `->url(..)`.

### `columnSpanFull` {#column-span-full}

Stretch the entry across all columns inside a 2- or 3-column `InfolistSection`.

```php check="TextEntry,columnSpanFull"
TextEntry::make('email')->columnSpanFull();
```

:::cards
- infolists | Infolists | Organize `InfolistSection` cards and `->aside()` layouts.
- tables/text-column | TextColumn | Matching text column for PHP list tables.
:::
