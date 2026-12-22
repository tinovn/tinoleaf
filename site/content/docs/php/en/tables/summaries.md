---
title: Selection summary bar
navTitle: Selection summary bar
groupTitle: Guides
description: Attach ->sum(), ->avg(), ->min(), and ->max() to MoneyColumn and NumberColumn in PHP for scoped filtered aggregates and instant Excel-style client row tallies.
order: 52.8
---

On operational tables such as orders, payouts, or inventory, Tinoleaf renders a **single-line summary bar** in the table card footer directly above pagination (`aria-live="polite"`). When no row is selected, the bar displays `Rows.summaries` aggregated by the server across the viewer's **entire filtered query**; as soon as an operator ticks two or three rows for quick Excel-style reconciliation, the bar switches immediately in the browser (with zero network requests) to the exact summary of the selected rows.

:::showcase table-summaries

## Declaring summaries on `MoneyColumn` and `NumberColumn` {#declaring}

Only numeric columns — `MoneyColumn` and `NumberColumn` — expose `->sum()`, `->avg()`, `->min()`, `->max()`, and `->summarize([...])`. Metrics appear in the order declared and automatically deduplicate repeated calls:

{{php-snippet:order-column-summaries}}

Multiple columns on the same table can declare summaries simultaneously (for example, average price alongside total stock on `ProductResource`), or pass an explicit list of `SummaryKind` cases to `->summarize(..)`:

```php check="Table,MoneyColumn,NumberColumn,SummaryKind,column,label,suffix,sortable,avg,min,max,summarize,Sum,Avg"
use Tinoleaf\Schema\SummaryKind;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Table;

Table::make()
    ->column(
        MoneyColumn::make('price')
            ->label('Price')
            ->sortable()
            ->avg()
            ->min()
            ->max(),
    )
    ->column(
        NumberColumn::make('stock')
            ->label('Stock')
            ->suffix('pcs')
            ->sortable()
            ->summarize([SummaryKind::Sum, SummaryKind::Avg]),
    );
```

Tables that declare at least one summary column **without any bulk actions** (`bulkActions` and `exportCsv` both omitted, as on Orders) automatically enable row checkboxes for reconciliation while suppressing any empty bulk action bar above the table header.

## Two modes: full filtered query vs. selected rows {#two-modes}

- **Unselected (`selected.size === 0`):** the renderer formats `Rows.summaries` returned by `GET {path}/_rows/{resource}`, `GET {path}/_relations/{resource}/{key}/{relation}/_rows`, or `GET {path}/_pages/{page}/_tables/{block}`. Values stay identical across page 1 and page 2 of the same query, and narrow automatically with `?tab=`, `?q=`, `?filter[...]`, `?rules=`, and `?trashed=`.
- **Selected (`selected.size > 0`):** the renderer computes `Sum`, `Average`, `Minimum`, and `Maximum` purely in the browser across the ticked rows on screen with **zero network calls**. Cells holding `null` are excluded from the `Average` denominator so averages are never skewed or `NaN`. Clicking **Show full table summary** switches the bar to full-table totals without clearing the ticked rows or changing the bulk action bar, and turns the button into **Show selected summary** to switch back (ticking or unticking another row automatically returns to selected mode).
- **Empty result (`total == 0`):** the server omits the `summaries` key completely (never emitting misleading `0` totals when no records match) and the renderer hides both the summary bar and pagination.

## Scope security and boot validation {#security}

- **Single derived-subquery aggregate over the scoped query:** the server clones the filtered Eloquent query prior to pagination (including the viewer's `Resource::query($user)`, soft-delete state, relation foreign-key scope or `PageTable::narrow(..)`, plus `?tab=`, `?q=`, `?filter[...]`, and `?rules=`) and wraps it in one derived subquery `fromSub(..., '_tl_sum')`. Out-of-scope records, soft-deleted rows in live views, and sibling parent records can never leak into any aggregate.
- **Strict server allowlist:** clients cannot request arbitrary columns or aggregate functions via query parameters. Every SQL identifier in `SUM` / `AVG` / `MIN` / `MAX` comes from the validated server column declaration, wrapped through `Grammar::wrap`, while all filter values remain bound parameters.
- **Boot and schema checks for sensitive or non-numeric columns:** `Panel::check()` throws `PanelConfigurationException` during `boot()` if summaries are declared on a primary key, `*_id` foreign key, `->belongsTo(..)` relationship column, `$hidden` model attribute, any column flagged by `Resource::sensitiveFields()` (including user balances or salaries such as `balance`, `credit`, `salary`), a column with non-numeric Eloquent `$casts` or a non-numeric `Resource::form()` field, or a dashboard `TableWidget` column. Running `php artisan tinoleaf:check` additionally validates live database column types via `Schema::getColumns`.
- **Cross-database numeric normalization:** MySQL and PostgreSQL return `SUM(BIGINT)` and `AVG(...)` as string-encoded `DECIMAL` values; `RowProjector::summarize` parses and normalizes whole numbers and decimals consistently across SQLite, PostgreSQL 18, and MySQL 8.4.

## Testing {#testing}

```php check="Json,Rows"
$p1 = Json::decode(
    Rows::class,
    $this->actingAs($admin)->getJson('/admin/_rows/orders?per_page=10&page=1')->assertOk()->getContent(),
);
$p2 = Json::decode(
    Rows::class,
    $this->actingAs($admin)->getJson('/admin/_rows/orders?per_page=10&page=2')->assertOk()->getContent(),
);
```

:::cards
- tables/money-column | MoneyColumn | Minor-unit integer VND and ISO 4217 money formatting on cells and summaries.
- tables/number-column | NumberColumn | Right-aligned `tabular-nums` numeric columns with precision and unit suffixes.
- tables/shortcuts-and-tabs | Shortcuts bar and saved views | Combine one-click filter tabs with summaries that narrow automatically per view.
:::
