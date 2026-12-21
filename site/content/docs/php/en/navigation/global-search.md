---
title: Global search (⌘K)
navTitle: Global search
description: Enable panel-wide ⌘K / Ctrl+K search in the Topbar using globallySearchableColumns(), globalSearchSubtitle(), and Panel::globalSearchPlaceholder() in PHP.
order: 86
---

Global search mounts a **`⌘K` / `Ctrl+K`** search input in the top bar (`Topbar`). From any screen, staff can type accent-insensitive Vietnamese or English to jump to a sidebar page or open matching records across multiple resources at once.

## Declare searchable columns on `Resource` {#declare-resource}

By default `globallySearchableColumns()` returns `[]` and the resource does **not** participate in global search. Override `globallySearchableColumns()` and optionally `globalSearchSubtitle(Model $record)`:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Resource,Model"
public static function globallySearchableColumns(): array
{
    return ['name', 'sku'];
}

public static function globalSearchSubtitle(Model $record): ?string
{
    /** @var \App\Models\Product $record */
    return 'SKU ' . $record->sku;
}
```

- Each column name must be a plain SQL identifier matching a column on the Eloquent model's table (validated statically by `Panel::check()` and against the live database by `php artisan tinoleaf:check`).
- `globalSearchSubtitle($record)` runs only on records returned by `Resource::query($user)`; returning `null` or `''` omits the subtitle.

## Customize the placeholder on `Panel` {#panel-placeholder}

Call `->globalSearchPlaceholder(...)` on `Panel` in your `PanelProvider`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->id('admin')
    ->path('/admin')
    ->globalSearchPlaceholder('Search orders, products, customers…');
```

Empty or whitespace-only placeholders fail `Panel::check()` at `boot()`.

## Boot-time checks (`Panel::check()`) {#boot-checks}

- **Plain, unique SQL identifiers:** ASCII letters, digits, and `_` with no duplicates.
- **Sensitive columns blocked:** fails at boot for credentials, secrets, or sensitive personal IDs (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, `api_token`, `client_secret`, `ssn`, `cccd`, …).

## Keyboard and top bar behavior {#keyboard-behavior}

- **Hidden when unauthorized:** appears only when `_schema` emits `global_search` (the user passes `Policy::viewAny` on at least one globally searchable resource).
- **Keyboard navigation:** `⌘K` / `Ctrl+K` opens the dropdown, `ArrowUp` / `ArrowDown` moves selection, `Enter` opens the selected hit, and `Escape` closes and restores focus.
- **Navigation matches + server hits:** accent-insensitive matches from `navigation` appear first, followed by records from `GET {path}/_search?q=` (180 ms debounce, `AbortController`, 15 s cache).

## Server security rules {#server-security}

`GET {path}/_search?q=` follows `schema/v1/http-contract.md`:

| Rule | Server behavior |
| --- | --- |
| Auth & panel gate | Requires signed-in session (`401`) plus `access` and `loginGuard` (`403`) |
| Rate limit | Up to `60` requests / minute / user (`429` with `Retry-After`) |
| `q` length | Trimmed; empty returns `{"hits": []}`; over `100` Unicode chars returns `422` |
| Authorization & scope | Queries only resources passing `Policy::viewAny`, scoped by `Resource::query($user)` and excluding `deleted_at` when `SoftDeletes` is active |
| Result caps | Up to `5` hits per resource and `20` hits total |
| Target `href` | Prefers View page (`infolist()` + `Policy::view`), then Edit (`Policy::update`), then List filtered by `?q=` |

:::cards
- panels | Panels | Full list of `Panel` methods including `globalSearchPlaceholder()`.
- panels/boot-checks | Boot checks | Rules enforced by `Panel::check()` and `php artisan tinoleaf:check`.
- resources/scoping | Row scoping | How `Resource::query($user)` scopes every read including `_search`.
:::
