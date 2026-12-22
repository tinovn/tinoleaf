---
title: Selection summary bar
navTitle: Selection summary bar
groupTitle: Guides
description: Attach .Sum(), .Avg(), .Min(), and .Max() to MoneyColumn and NumberColumn in Go for scoped filtered aggregates and instant Excel-style client row tallies.
order: 52.8
---

On operational tables such as orders, payouts, or inventory, Tinoleaf renders a **single-line summary bar** in the table card footer directly above pagination (`aria-live="polite"`). When no row is selected, the bar displays `Rows.summaries` aggregated by the server across the viewer's **entire filtered query**; as soon as an operator ticks two or three rows for quick Excel-style reconciliation, the bar switches immediately in the browser (with zero network requests) to the exact summary of the selected rows.

:::showcase table-summaries

## Declaring summaries on `MoneyColumn` and `NumberColumn` {#declaring}

Only numeric columns — `NewMoneyColumn` (`IntegerValue`) and `NewNumberColumn` (`NumberValue`) — expose `.Sum()`, `.Avg()`, `.Min()`, `.Max()`, and `.Summarize(kinds...)`. Metrics appear in the order declared and automatically deduplicate repeated calls:

{{go-snippet:order-column-summaries}}

Multiple columns on the same table can declare summaries simultaneously (for example, average price alongside total stock on `Products`), or pass an explicit list of `schema.SummaryKind` constants to `.Summarize(..)`:

```go check="NewTable,Column,NewMoneyColumn,NewNumberColumn,Label,Suffix,Sortable,Avg,Min,Max,Summarize,SummarySum,SummaryAvg"
tinoleaf.NewTable().
	Column(
		tinoleaf.NewMoneyColumn(&p.Price).
			Label("Price").
			Sortable().
			Avg().
			Min().
			Max(),
	).
	Column(
		tinoleaf.NewNumberColumn(&p.Stock).
			Label("Stock").
			Suffix("pcs").
			Sortable().
			Summarize(schema.SummarySum, schema.SummaryAvg),
	)
```

Tables that declare at least one summary column **without any bulk actions** (`BulkActions` and `ExportCSV` both omitted, as on Orders) automatically enable row checkboxes for reconciliation while suppressing any empty bulk action bar above the table header.

## Two modes: full filtered query vs. selected rows {#two-modes}

- **Unselected (`selected.size === 0`):** the renderer formats `Rows.summaries` returned by `GET {path}/_rows/{resource}`, `GET {path}/_relations/{resource}/{key}/{relation}/_rows`, or `GET {path}/_pages/{page}/_tables/{block}`. Values stay identical across page 1 and page 2 of the same query, and narrow automatically with `?tab=`, `?q=`, `?filter[...]`, `?rules=`, and `?trashed=`.
- **Selected (`selected.size > 0`):** the renderer computes `Sum`, `Average`, `Minimum`, and `Maximum` purely in the browser across the ticked rows on screen with **zero network calls**. Cells holding `null` are excluded from the `Average` denominator so averages are never skewed or `NaN`. Clicking **Show full table summary** switches the bar to full-table totals without clearing the ticked rows or changing the bulk action bar, and turns the button into **Show selected summary** to switch back (ticking or unticking another row automatically returns to selected mode).
- **Empty result (`total == 0`):** the server omits the `summaries` key completely (never emitting misleading `0` totals when no records match) and the renderer hides both the summary bar and pagination.

## Scope security and boot validation {#security}

- **Single derived-subquery aggregate over the scoped query:** the server wraps the unordered filtered query (including the viewer's `Resource.Query(ctx, user)`, soft-delete state, relation foreign-key scope or `PageTable.Narrow(..)`, plus `?tab=`, `?q=`, `?filter[...]`, and `?rules=`) in one derived subquery `db.TableSub(..., "_tl_sum")` before pagination. Out-of-scope records, soft-deleted rows in live views, and sibling parent records can never leak into any aggregate.
- **Strict server allowlist:** clients cannot request arbitrary columns or aggregate functions via query parameters. Every SQL identifier in `SUM` / `AVG` / `MIN` / `MAX` comes from the validated server column declaration while all filter values remain bound parameters.
- **Boot rejection of sensitive or invalid columns (`tinoleaf.New`):** startup fails immediately if summaries are declared on a primary key, `*_id` foreign key, `.BelongsTo(..)` relationship column, `json:"-"` hidden field, any column flagged by `SensitiveFields` (including user balances or salaries such as `balance`, `credit`, `salary`), or a dashboard `TableWidget` column.
- **Cross-database numeric normalization:** PostgreSQL and MySQL return `SUM(BIGINT)` and `AVG(...)` as string/byte `NUMERIC`/`DECIMAL` values in `database/sql`; Tinoleaf parses and normalizes whole numbers and decimals consistently across SQLite, PostgreSQL 18, and MySQL 8.4.

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
p1 := client.ActingAs(adminUser).Get("/admin/_rows/orders?per_page=10&page=1")
p1.AssertOK()

p2 := client.ActingAs(adminUser).Get("/admin/_rows/orders?per_page=10&page=2")
p2.AssertOK()
```

:::cards
- tables/money-column | MoneyColumn | Minor-unit integer VND and ISO 4217 money formatting on cells and summaries.
- tables/number-column | NumberColumn | Right-aligned `tabular-nums` numeric columns with precision and unit suffixes.
- tables/shortcuts-and-tabs | Shortcuts bar and saved views | Combine one-click filter tabs with summaries that narrow automatically per view.
:::
