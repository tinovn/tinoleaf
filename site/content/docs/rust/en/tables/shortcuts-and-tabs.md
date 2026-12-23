---
title: Shortcuts bar and saved views
navTitle: Shortcuts & tabs
groupTitle: Guides
description: Combine developer-declared TableTab presets with async scoped badge counts and personal or team-shared SavedViews on a single PageTabs strip in Rust.
order: 52.5
---

On operational tables such as orders or inventory, Tinoleaf unifies preset tabs and saved filter views into **one `"Shortcuts"` (`Lối tắt`) strip** built on `PageTabs`: developer-declared `TableTab` items sit on the left (with live scoped badge counts loaded asynchronously from `GET {path}/_tab-counts/{resource}` without blocking `_rows`), followed on the exact same bar by team-shared and personal shortcuts (`SavedViews`). Whenever a user adjusts search, filters, rules, or sorting away from the active tab, a compact **`+ Save shortcut`** action appears at the end of the strip.

:::showcase table-shortcuts

## Enabling `SavedViews` and the package migration {#enabling-saved-views}

Add a migration calling `tinoleaf::saved_views::create_table(tx)` to create `tinoleaf_saved_views`, then opt in on `Panel<U>` with `.saved_views(..)`. The `.can_share(..)` policy defaults to **`false`**: regular staff can still create, rename, update, and delete personal shortcuts, while creating or managing team-shared shortcuts requires the closure to return `true`:

```rust check="Panel,SavedViews,saved_views,can_share,create_table"
// Inside your migration:
tinoleaf::saved_views::create_table(tx).await?;

// On Panel<User>:
Panel::new("admin", "/admin")
    .saved_views(SavedViews::new().can_share(|user: &User| user.is_admin))
```

## Declaring `TableTab` presets and `.saved_views()` {#declaring-tabs}

Inside `Resource::table`, register preset tabs via `.tabs([...])` (or repeated `.tab(..)` calls) alongside `.saved_views()`. `TableTab::all(label)` represents the un-narrowed tab (preserving the full `Resource::query(user)` scope), whereas `TableTab::make(slug, label).query(|q, user| ...)` narrows that scope further. Only tabs opting into `.badge()` execute `COUNT(*)` on `/_tab-counts/{resource}`:

{{snippet:order-shortcuts-tabs}}

Pick the initial active tab with `.default_tab("slug")` (defaults to the first declared tab) and assign `Color::Danger` for actionable stock alerts as in `ProductResource`:

```rust check="Table,TableTab,Color,tabs,all,make,query,badge,badge_color,default_tab,saved_views,Danger"
Table::<Product>::new()
    .saved_views()
    .tabs([
        TableTab::all("All"),
        TableTab::make("selling", "On sale")
            .query(|q, _user: &User| q.where_eq(Product::is_visible, true)),
        TableTab::make("low-stock", "Low stock")
            .query(|q, _user: &User| q.where_lte(Product::stock, 5))
            .badge()
            .badge_color(Color::Danger),
    ])
    .default_tab("all")
```

### A tab's own order (`default_sort`) {#own-order}

`.default_sort(column, direction)` on a `TableTab` sets the order of the rows while that tab is open, instead of `Table::default_sort`. The arrow in the column header follows the open tab. Once the viewer clicks a column, their order wins and stays when they switch tabs:

```rust check="TableTab,SortDirection,make,query,default_sort"
TableTab::make("low-stock", "Low stock")
    .query(|q, _user: &User| q.where_lte(Product::stock, 5))
    .default_sort(Product::stock, SortDirection::Asc)
```

`_rows` and `_export` without `sort` use this order too.

## Startup validation (`Panel::check`) {#boot-checks}

- Calling `Table::saved_views()` on a `Panel` without `Panel::saved_views(..)` stops startup immediately with an actionable message.
- Each table supports up to `12` tabs; every `slug` must be unique kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`); trimmed labels must be `1..=60` characters; `default_tab` must reference a declared `slug`.
- Every tab not created with `TableTab::all(..)` must provide `.query(..)`.
- A tab's `default_sort` must not target a `.mask_vn_id()` column, and cannot be combined with `.reorderable(..)` (that table always follows the dragged order).
- `RelationManager` tables inherited from a target resource automatically strip `tabs`, `default_tab`, and `saved_views`; declaring them explicitly on a custom `RelationManager` table or a `CustomPage` `PageTable` fails `Panel::check`.

## Row-scope security and HTTP contract {#security}

- **Never widens `Resource::query(user)`:** a shortcut stores only filter parameters (`SavedViewState`: `tab`, `q`, `filters`, `rules`, `sort`, `dir`, `column_order`, `hidden_columns`), never record keys or cached rows. When an administrator shares a shortcut and a branch-scoped staff member selects it, `/_rows`, `/_export`, and `/_tab-counts` all execute strictly inside that viewer's `Resource::query(viewer)`.
- **Personal isolation (`404`) and share gating (`403` before `422`):** reading, updating, or deleting another user's personal shortcut returns `404` for everyone (including administrators). Submitting `is_shared: true` or mutating a shared shortcut when `can_share` is `false` returns `403` before `422` payload validation.
- **State validation and resource caps:** request bodies are capped at `16 KB`, names at `1..=60` trimmed characters, and storage at `50` shortcuts per user per resource (`50` shared per resource) with write rate limiting (`429`). Every field in `state` passes the same allowlists as `_rows` and `_table-preferences`, and stale tabs/columns removed in later deploys are stripped gracefully on `GET /_views/{resource}`.

:::cards
- tables/advanced-filters | Sentence advanced filters | Compose multi-rule conditions and save them as one-click shortcuts on PageTabs.
- tables/customizing-tables | Customizing tables | Capture column order and hidden columns inside a shortcut without overwriting personal preferences.
:::
