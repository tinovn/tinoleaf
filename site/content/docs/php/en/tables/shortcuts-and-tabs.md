---
title: Shortcuts bar and saved views
navTitle: Shortcuts & tabs
groupTitle: Guides
description: Combine developer-declared TableTab presets with async scoped badge counts and personal or team-shared SavedViews on a single PageTabs strip in PHP.
order: 52.5
---

On operational tables such as orders or inventory, Tinoleaf unifies preset tabs and saved filter views into **one `"Shortcuts"` (`Lối tắt`) strip** built on `PageTabs`: developer-declared `TableTab` items sit on the left (with live scoped badge counts loaded asynchronously from `GET {path}/_tab-counts/{resource}` without blocking `_rows`), followed on the exact same bar by team-shared and personal shortcuts (`SavedViews`). Whenever a user adjusts search, filters, rules, or sorting away from the active tab, a compact **`+ Save shortcut`** action appears at the end of the strip.

:::showcase table-shortcuts

## Enabling `SavedViews` and the package migration {#enabling-saved-views}

The `tinovn/tinoleaf` package auto-registers the `tinoleaf_saved_views` migration via `TinoleafMigrations::createSavedViewsTable()` when you run `php artisan migrate`. Enable `$panel->savedViews(..)` in your `PanelProvider`: `->canShare(..)` defaults to **`false`**, so regular staff can create, rename, update, and delete personal shortcuts while only permitted accounts may create or manage team-shared shortcuts:

```php check="Panel,SavedViews,savedViews,canShare"
use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Panel;
use Tinoleaf\Tables\SavedViews;

$panel->savedViews(
    SavedViews::make()->canShare(
        static fn (Authenticatable $user): bool => (bool) ($user->is_admin ?? false),
    ),
);
```

## Declaring `TableTab` presets and `->savedViews()` {#declaring-tabs}

Inside `Resource::table(Table $table)`, register preset tabs via `->tabs([...])` (or repeated `->tab(..)` calls) alongside `->savedViews()`. `TableTab::all($label)` represents the un-narrowed tab (preserving the full `Resource::query($user)` scope), whereas `TableTab::make($slug, $label)->query(fn (Builder $q, Authenticatable $user) => ...)` narrows that scope inside parenthesized `RecordScope::narrow` groups. Only tabs opting into `->badge()` execute `COUNT(*)` on `/_tab-counts/{resource}`:

{{php-snippet:order-shortcuts-tabs}}

Pick the initial active tab with `->defaultTab('slug')` (defaults to the first declared tab) and assign `Color::Danger` for low-stock alerts as in `ProductResource`:

```php check="Table,TableTab,Color,tabs,all,query,badge,badgeColor,defaultTab,savedViews,Danger"
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Tinoleaf\Schema\Color;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tables\TableTab;

Table::make()
    ->savedViews()
    ->tabs([
        TableTab::all('All'),
        TableTab::make('selling', 'On sale')
            ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('products.is_visible', true)),
        TableTab::make('low-stock', 'Low stock')
            ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('products.stock', '<=', 5))
            ->badge()
            ->badgeColor(Color::Danger),
    ])
    ->defaultTab('all');
```

## Startup validation (`Panel::check()`) {#boot-checks}

- Calling `Table::savedViews()` on a `Panel` without `$panel->savedViews(..)` throws `PanelConfigurationException` immediately during `boot()`.
- Each table supports up to `12` tabs; every `slug` must be unique kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`); trimmed labels must be `1..60` characters; `defaultTab` must reference a declared `slug`; every non-`TableTab::all(..)` tab must provide `->query(..)`.
- `RelationManager` tables inherited from a target resource automatically strip `tabs`, `default_tab`, and `saved_views` (`withoutShortcuts()`); declaring them explicitly on a custom `RelationManager` table or a `CustomPage` `PageTable` fails `Panel::check()`.

## Row-scope security and HTTP contract {#security}

- **Never widens `Resource::query($user)`:** a shortcut stores only filter parameters (`SavedViewState`: `tab`, `q`, `filters`, `rules`, `sort`, `dir`, `column_order`, `hidden_columns`), never record keys or cached rows. When an administrator shares a shortcut and a branch-scoped staff member selects it, `/_rows`, `/_export`, and `/_tab-counts` all execute strictly inside that viewer's `Resource::query($viewer)`.
- **Personal isolation (`404`) and share gating (`403` before `422`):** reading, updating, or deleting another user's personal shortcut returns `404` on all methods (including for administrators). Submitting `is_shared: true` or mutating a shared shortcut when `canShare` returns `false` returns `403` before `422` payload validation.
- **State validation and resource caps:** request bodies are capped at `16 KB`, names at `1..60` trimmed characters, and storage at `50` shortcuts per user per resource (`50` shared per resource) with `RateLimiter` throttling (`429`). Every field in `state` passes the same allowlists as `_rows` and `_table-preferences`, and stale tabs/columns removed in later deploys are stripped gracefully on `GET /_views/{resource}`.

:::cards
- tables/advanced-filters | Sentence advanced filters | Compose multi-rule conditions and save them as one-click shortcuts on PageTabs.
- tables/customizing-tables | Customizing tables | Capture column order and hidden columns inside a shortcut without overwriting personal preferences.
:::
