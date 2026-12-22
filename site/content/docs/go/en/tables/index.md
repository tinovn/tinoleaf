---
title: Tables
navTitle: Overview
sectionTitle: Tables
description: Declare list tables in Go with typed field-pointer columns, accent-insensitive Vietnamese search on SQLite, PostgreSQL, and MySQL, chip and ternary filters, sorting, pagination, and actions.
order: 50
---

`Resource.Table` receives a prototype `*M` pointer and returns a `*tinoleaf.Table` describing columns, filters, default ordering, page size, empty-state copy, and row/bulk actions. `GET {path}/_rows/{resource}` executes the scoped query on each request.

{{go-snippet:product-table}}

:::preview table

## Table component library {#component-library}

:::gallery tables

## Table-level methods {#table-methods}

| Method | Purpose |
| --- | --- |
| `.Column(..)` | Appends `NewTextColumn`, `NewMoneyColumn`, `NewNumberColumn`, `NewBadgeColumn`, `NewToggleColumn`, or `NewDateColumn` |
| `.Filter(..)` | Adds `NewSelectFilter` (dropdown or `.Chips()`), `NewTernaryFilter`, or `NewDateRangeFilter` above the table |
| `.AdvancedFilters()` | Enables the sentence-based advanced filter builder (`?rules=`, up to 10 `all`/`any` rules) derived from non-sensitive columns; extend or override via `.AdvancedFilterField(..)` / `.AdvancedFilterFields(..)` |
| `.Tab(..)`, `.Tabs(..)`, `.DefaultTab(..)` | Declares up to 12 `TableTab` preset tabs on the unified `PageTabs` shortcuts strip with optional async scoped `.Badge()` counts |
| `.SavedViews()` | Lets users save, rename, update, and delete personal or team-shared filter shortcuts on the same `PageTabs` strip (requires `Panel.SavedViews`) |
| `.QuickView()` | Enables the right-side quick-view drawer (`?preview=<key>`) on the list page, reusing `Infolist`, `CanView`, and `HeaderActions` |
| `.DefaultSort(&p.Col, dir)` | Initial sort column and `tinoleaf.Asc` / `tinoleaf.Desc` (defaults to primary key descending) |
| `.Reorderable(&c.Position)` | Enables drag-and-drop and keyboard row reordering, writing `1..n` to an integer column and sorting by it by default |
| `.BeforeReorder(fn)` | Hook called inside the `_reorder` transaction with records in the requested order; return `*web.InputError` for `422` |
| `.PerPage(int)` | Default page size from `{10, 25, 50, 100}` (default `25`, checked at boot) |
| `.EmptyState(title, desc)` | Custom heading and subtitle when no rows match |
| `.EmptyAction(label, url)` | Primary link button below the empty-state description (static relative URL, `1..60` character label; requires `EmptyState`) |
| `.EditAction()`, `.DeleteAction()` | Enables row edit (`CanUpdate`) and single-row delete (`CanDelete`) buttons |
| `.BulkDeleteAction()` | Enables multi-row transactional deletion (`CanDelete` per row) |
| `.ExportCSV(..)` | Enables CSV export in the page header and bulk toolbar via `NewCSVExport` (mandatory `CanExport`) |
| `.ImportCSV(..)` | Enables the CSV import dialog with template download and row validation via `NewCSVImport` (mandatory `CanImport`) |

## Empty-state action button (`EmptyAction`) {#empty-state-action}

Attach a primary link button (native `<a href>` loading the full page) below the empty-state description when a table has no data. The renderer displays the button only when the table is **genuinely empty** (no search text, no active filter value, and not in trash mode).

### Static URL on a resource table (`Table.EmptyAction`) {#empty-action-table}

```go check="NewTable,Column,NewTextColumn,EmptyState,EmptyAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&c.Name).Label("Name")).
	EmptyState("No categories yet", "Create your first category to group products.").
	EmptyAction("Create category", "/admin/categories/create")
```

### Per-parent URL on a relation table (`Relation.EmptyAction`) {#empty-action-relation}

On `NewHasMany` or `NewBelongsToMany`, use `.EmptyAction(label, func(*M) string)` to compute the URL from the loaded parent record on both edit and view pages. In the Go Shop example, the product **Tags** relation links to the tags list:

{{go-snippet:product-tags-empty-action}}

- **Overrides static table buttons:** if the relation's table also sets `Table.EmptyAction`, the relation's dynamic `.EmptyAction` overrides it; returning `""` omits the button completely (including any static button).
- **URL safety and warnings:** URLs follow the shared safe relative URL rule (starts with `/`, not `//`, no `\`, no whitespace or control characters, at most `2048` characters). An unsafe URL returned by the closure drops the button and logs one `warn`.
- **Boot checks:** fails startup if any table (resource or relation) sets `EmptyAction` without `EmptyState`, uses an empty label or one over `60` characters, or gives a static URL violating the URL rule.

## Drag-and-drop row reordering (`Reorderable` & `BeforeReorder`) {#reorderable}

Call `.Reorderable(&c.Position)` on an integer column (`IntegerValue`: `int*` / `uint*`) to enable drag handles, move-up/move-down buttons, and keyboard reordering. When the URL has no `sort` query parameter, `GET {path}/_rows/{resource}` defaults to sorting by the order column ascending, then primary key ascending:

{{go-snippet:category-reorderable}}

Attach `.BeforeReorder(func(ctx context.Context, user *U, records []*M) error)` to enforce business rules on the requested order before positions are saved. Returning `*web.InputError` rolls back the transaction and returns `422`:

```go check="NewTable,Column,NewTextColumn,Reorderable,BeforeReorder"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&c.Name)).
	Reorderable(&c.Position).
	BeforeReorder(func(ctx context.Context, user *models.User, records []*models.Category) error {
		if len(records) > 0 && records[0].Slug == "archive" {
			return &web.InputError{Fields: validation.Errors{{
				Field:    "keys",
				Messages: []string{"The archive category cannot be placed first."},
			}}}
		}
		return nil
	})
```

### Server rules for `POST {path}/_records/{resource}/_reorder` {#reorder-contract}

- Tables without `.Reorderable(..)` return `404`.
- `CanViewAny` runs before body validation (`403` before `422`), and `CanUpdate` is checked for every record in scope (`403` if even one row is denied).
- The `{"keys": [...]}` body must list `1..=200` distinct keys matching **every** live record in `Query(ctx, user)` (excluding trashed rows); a mismatch returns `422` (`"The list has changed; reload the page."`).
- Positions `1..n` are written in a single transaction, returning `204`.

:::cards
- tables/columns | Columns | Configure all six Go column types, secondary `.Description(..)` lines, badges, and breakpoints.
- tables/search-and-filters | Search and filters | Enable accent-insensitive Vietnamese search across SQLite, PostgreSQL, and MySQL, plus relationship filters, chips, and sorting.
- tables/shortcuts-and-tabs | Shortcuts bar and saved views | Combine preset filter tabs with async scoped badge counts and personal or team-shared shortcuts on one PageTabs strip.
- tables/quick-view | Quick-view drawer | Inspect record details, review masked fields, and run authorized actions directly on the list page.
- tables/summaries | Selection summary bar | Display scoped filtered Sum, Average, Minimum, and Maximum in the table footer and switch instantly to ticked rows.
- guides/databases-and-search | Databases and search | Inspect dialect-specific folding SQL and add indexes for large tables.
- tables/sqlitefold | SQLite accent folding | Learn how `go/sqlitefold` and `go/fold` accelerate Vietnamese search on SQLite.
- actions | Actions | Understand row `_can` flags and transactional `bulk_delete`.
- actions/exports-and-imports | Exports and imports (CSV) | Configure `NewCSVExport` and `NewCSVImport` on `*tinoleaf.Table` with mandatory abilities.
:::
