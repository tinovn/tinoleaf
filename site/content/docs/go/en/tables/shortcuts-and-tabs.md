---
title: Shortcuts bar and saved views
navTitle: Shortcuts & tabs
groupTitle: Guides
description: Combine developer-declared TableTab presets with async scoped badge counts and personal or team-shared SavedViews on a single PageTabs strip in Go.
order: 52.5
---

On operational tables such as orders or inventory, Tinoleaf unifies preset tabs and saved filter views into **one `"Shortcuts"` (`Lối tắt`) strip** built on `PageTabs`: developer-declared `TableTab` items sit on the left (with live scoped badge counts loaded asynchronously from `GET {path}/_tab-counts/{resource}` without blocking `_rows`), followed on the exact same bar by team-shared and personal shortcuts (`SavedViews`). Whenever a user adjusts search, filters, rules, or sorting away from the active tab, a compact **`+ Save shortcut`** action appears at the end of the strip.

:::showcase table-shortcuts

## Enabling `SavedViews` and the package migration {#enabling-saved-views}

Register the built-in `tinoleaf.CreateSavedViewsTable` helper (table `tinoleaf_saved_views`) in `database/migrations/migrations.go`, then opt in on `*tinoleaf.Panel[U]` with `.SavedViews(..)`. The `.CanShare(..)` ability defaults to **`false`**: regular staff can still create, rename, update, and delete personal shortcuts, while creating or managing team-shared shortcuts requires the ability to allow the user:

```go check="NewPanel,NewSavedViews,SavedViews,CanShare,CreateSavedViewsTable"
// Inside database/migrations/migrations.go:
// Up: tinoleaf.CreateSavedViewsTable

// On *tinoleaf.Panel[models.User]:
tinoleaf.NewPanel[models.User]("admin", "/admin").
	SavedViews(tinoleaf.NewSavedViews[models.User]().CanShare(policies.IsAdmin))
```

## Declaring `TableTab` presets and `.SavedViews()` {#declaring-tabs}

Inside `Resource.Table`, register preset tabs via `.Tabs(...)` (or repeated `.Tab(..)` calls) alongside `.SavedViews()`. `tinoleaf.NewAllTableTab[M, U](label)` represents the un-narrowed tab (preserving the full `Resource.Query(ctx, user)` scope), whereas `tinoleaf.NewTableTab[M, U](slug, label, fn)` narrows `*db.Query[M]` further. Only tabs opting into `.Badge()` run `COUNT(*)` on `/_tab-counts/{resource}`:

{{go-snippet:order-shortcuts-tabs}}

Pick the initial active tab with `.DefaultTab("slug")` (defaults to the first declared tab) and assign `schema.ColorDanger` for low-stock alerts as in `Products`:

```go check="NewTable,NewAllTableTab,NewTableTab,Tabs,DefaultTab,SavedViews,Badge,BadgeColor,ColorDanger"
tinoleaf.NewTable().
	SavedViews().
	Tabs(
		tinoleaf.NewAllTableTab[models.Product, models.User]("All"),
		tinoleaf.NewTableTab[models.Product, models.User](
			"selling",
			"On sale",
			func(q *db.Query[models.Product], _ *models.User) *db.Query[models.Product] {
				return q.Where("products.is_visible = ?", true)
			},
		),
		tinoleaf.NewTableTab[models.Product, models.User](
			"low-stock",
			"Low stock",
			func(q *db.Query[models.Product], _ *models.User) *db.Query[models.Product] {
				return q.Where("products.stock <= ?", 5)
			},
		).Badge().BadgeColor(schema.ColorDanger),
	).
	DefaultTab("all")
```

## Startup validation {#boot-checks}

- Calling `(*Table).SavedViews()` on a `Panel` without `(*Panel).SavedViews(..)` fails startup immediately in `tinoleaf.New`.
- Each table supports up to `12` tabs; every `slug` must be unique kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`); trimmed labels must be `1..=60` characters; `DefaultTab` must reference a declared `slug`; `NewTableTab` requires a non-nil `query` callback.
- `RelationManager` tables inherited from a target resource automatically strip `tabs`, `default_tab`, and `saved_views`; declaring them explicitly on a custom `RelationManager` table or a `CustomPage` `PageTable` stops startup.

## Row-scope security and HTTP contract {#security}

- **Never widens `Resource.Query(ctx, user)`:** a shortcut stores only filter parameters (`SavedViewState`: `tab`, `q`, `filters`, `rules`, `sort`, `dir`, `column_order`, `hidden_columns`), never record keys or cached rows. When an administrator shares a shortcut and a branch-scoped staff member selects it, `/_rows`, `/_export`, and `/_tab-counts` all execute strictly inside that viewer's `Query(ctx, viewer)`.
- **Personal isolation (`404`) and share gating (`403` before `422`):** reading, updating, or deleting another user's personal shortcut returns `404` on all methods (including for administrators). Submitting `is_shared: true` or mutating a shared shortcut when `CanShare` denies access returns `403` before `422` payload validation.
- **State validation and resource caps:** request bodies are capped at `16 KB`, names at `1..=60` trimmed characters, and storage at `50` shortcuts per user per resource (`50` shared per resource) with write rate limiting (`429`). Every field in `state` passes the same allowlists as `_rows` and `_table-preferences`, and stale tabs/columns removed in later deploys are stripped gracefully on `GET /_views/{resource}`.

:::cards
- tables/advanced-filters | Sentence advanced filters | Compose multi-rule conditions and save them as one-click shortcuts on PageTabs.
- tables/customizing-tables | Customizing tables | Capture column order and hidden columns inside a shortcut without overwriting personal preferences.
:::
