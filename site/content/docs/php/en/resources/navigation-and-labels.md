---
title: Navigation, labels, and badges
navTitle: Navigation & badges
description: Customize $slug, canonical URL keys, singular/plural labels, two-tone icons, navigation groups, navigationBadge(), and $hiddenInNavigation in PHP.
order: 36
---

Each `Tinoleaf\Resource` subclass defines its URL segment, sidebar placement, two-tone icon, singular/plural labels, and live navigation badge counter.

## `$slug` rules and canonical URL keys {#slug-and-keys}

- **`$slug`:** `protected static ?string $slug = 'products';` sets the URL segment (`{path}/{slug}`). When `null`, Tinoleaf derives a plural kebab-case slug from `$model`. `Panel::check()` enforces `1..64` chars (`a-z`, `0-9`, `-`, not starting with `-`) and uniqueness per panel.
- **Canonical primary keys:** JSON keys are always strings (`"12"`, UUID, ULID). Integer keys must appear in canonical decimal form (`012`, `12.0`, and `+12` return `404`). String keys without `/` pass through verbatim.

## Labels, icons, and navigation grouping {#labels-and-groups}

- **`$label` and `$pluralLabel`:** `$label = 'order'` (singular) and `$pluralLabel = 'Orders'` (sidebar item and list heading).
- **`$icon`:** `protected static Icon $icon = Icon::Clipboard;` picks from the 48 two-tone icons in `Tinoleaf\Schema\Icon`.
- **Groups and clusters on `Panel`:** call `->navigationGroup('Sales')` before `->resource(OrderResource::class)` for sidebar headings, or `->cluster($slug, $label, $icon)` + `->clusterSection($label)` for grouped sub-navigation. Resources failing `Policy::viewAny($user)` are omitted from `navigation` and `Page.cluster`.

## Live sidebar badges with `navigationBadge()` {#navigation-badge}

Override `navigationBadge(Authenticatable $user): ?int` to display a live count beside the sidebar link (for example pending orders in `OrderResource`):

```php file="app/Tinoleaf/Admin/Resources/OrderResource.php" check="Resource,Authenticatable"
public static function navigationBadge(Authenticatable $user): ?int
{
    $pending = self::query($user)->where('status', 'new')->count();

    return $pending > 0 ? $pending : null;
}
```

- Runs only for resources where the user passes `Policy::viewAny($user)`.
- Returning `null` hides the badge; returning an integer displays a tabular pill.
- Exceptions thrown inside `navigationBadge()` are reported via Laravel's `report()` helper and the badge is omitted so the page still renders.

## Hide from sidebar with `$hiddenInNavigation` {#hidden-in-navigation}

Set `protected static bool $hiddenInNavigation = true;` for lookup resources (such as tags) that still need direct URLs, global search, and relationship support without crowding the sidebar:

```php file="app/Tinoleaf/Admin/Resources/TagResource.php" check="Resource,Icon"
final class TagResource extends Resource
{
    protected static string $model = Tag::class;
    protected static ?string $slug = 'tags';
    protected static Icon $icon = Icon::Tag;
    protected static string $label = 'tag';
    protected static string $pluralLabel = 'Tags';
    protected static bool $hiddenInNavigation = true;
}
```

- Omitted from `navigation` and `Page.cluster` items, and `navigationBadge()` is skipped.
- Direct URLs (`{path}/{slug}`, `_schema`, `_rows`, `_records`), authorization, global search, and relationship lookups (`Select`, `MultiSelect`, `BelongsToManyRelation`) continue to work normally.

:::cards
- panels | Panels | Organize navigation groups, clusters, branding, and widgets in `PanelProvider`.
- reference/icons-and-colors | Icons, colors, and frames | Browse all 48 values of `Tinoleaf\Schema\Icon`.
:::
