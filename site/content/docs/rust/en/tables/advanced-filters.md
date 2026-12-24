---
title: Sentence advanced filters
navTitle: Advanced filters
groupTitle: Filters
description: Compose up to 10 flat all/any natural-language conditions inside the Filters button on Rust tables with parenthesized SQL scope isolation and sensitive-column guards.
order: 50.9
---

`Table::advanced_filters()` enables a sentence-based advanced filter builder (`?rules=<FilterQuery JSON>`) directly inside `FilterBar`'s **"Filters"** popover without adding a permanent left sidebar. Operators compose up to 10 `all (and)` or `any (or)` rules read as natural Vietnamese or English sentences, rendered as removable chips below the toolbar and preserved on the URL.

:::showcase filter-advanced

## Usage {#usage}

Call `.advanced_filters()` to derive filterable fields automatically from non-sensitive table columns and filters, pairing `.advanced_filter_field(..)` for off-table columns (such as `Order::note` in Shop):

{{snippet:order-advanced-filters}}

To expose an explicit allowlist without auto-deriving from table columns, use `.advanced_filter_fields([...])`:

```rust check="Table,FilterField,advanced_filter_fields,money,text,belongs_to,select,options,boolean,label"
Table::new().advanced_filter_fields([
    FilterField::money(Order::total).label("Total"),
    FilterField::belongs_to(Order::customer_id, Customer::name).label("Customer"),
    FilterField::select(Order::status)
        .label("Status")
        .options([("new", "Pending"), ("paid", "Paid")]),
    FilterField::text(Order::note).label("Note"),
    FilterField::boolean(Product::is_visible).label("Visible"),
])
```

## Field kinds and operator matrix {#operator-matrix}

The server strictly validates `rule.field` against `Table.advanced_filters` and `rule.op` against the field's `FilterFieldKind` (`422` under `errors.rules` on mismatch):

| Kind (`kind`) | `FilterField<M>` builder | Allowed operators (`op`) |
| --- | --- | --- |
| `text` | `FilterField::text`, `FilterField::belongs_to` | `eq`, `neq`, `contains` (Vietnamese accent-insensitive), `is_empty`, `is_not_empty` |
| `number` | `FilterField::number` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `money` | `FilterField::money` (`.currency("VND")`) | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `date` | `FilterField::date` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty`, `today`, `past`, `upcoming`, `next_days` |
| `select` | `FilterField::select` (`.options(..)`) | `eq` (must belong to `options`), `neq`, `is_empty`, `is_not_empty` |
| `boolean` | `FilterField::boolean` | `eq` (`true` / `false`) |

### Relative to today (`today`, `past`, `upcoming`, `next_days`) {#relative-to-today}

`date` fields have four more operators that need no fixed date, so a saved shortcut such as "Expires in the next 7 days" is right on whatever day it is opened:

| Operator | Label | Matching records |
| --- | --- | --- |
| `today` | is today | Today |
| `past` | has passed | Before today |
| `upcoming` | is upcoming | Today or later |
| `next_days` (`value` from `1` to `3650`) | in the next N days | From today to the end of the Nth day after today |

The browser sends only the operator name and the number of days. The server works out "today" in the panel's timezone, so at 01:30 on 24 December in Vietnam it is 24 December, although it is still the 23rd in UTC. On a column with a time, the whole of today belongs to `today` and `upcoming`, including the hours already gone. Using these operators on a field that is not a `date` returns `422`.

### Your own "contains" condition (`contains_using`) {#contains-using}

Folding the column reads every row, which is slow on large tables. `.contains_using(..)` replaces the `contains` operator of a `FilterField::text` field with your own condition (Rust only), for example on an indexed `tsvector` column:

```rust check="FilterField,text,label,contains_using"
FilterField::text(Payment::content)
    .label("Content")
    .contains_using(|text| raw!("payments.search_index @@ websearch_to_tsquery('simple', {text})"))
```

- `text` is trimmed and has 1 to 200 characters, with `%` and `_` as typed. Values in `raw!` are always bound.
- The condition stands in its own group after `R::query(user)`, also when rules are joined by "or". It applies to rows and CSV exports.
- The other operators (`eq`, `neq`, `is_empty`, `is_not_empty`) stay as they are.
- On a `belongs_to` field, or a field that is not text, the application does not start.
- The search box of the table has its own hook, `Table::search_using`.

## Security and SQL parenthesization {#security}

- **Never widens `Resource::query(user)`:** all `rules` are wrapped in one parenthesized group `AND (rule_1 OR rule_2 ...)` applied after `R::query(user)` and soft-delete `deleted_at` clauses. `match: "any"` (`OR`) can never leak out-of-scope or trashed rows.
- **Sensitive-column blocklist and `belongs_to` policy checks:** `Panel::check` fails startup on sensitive fields (`password`, `remember_token`, `two_factor_*`, ...) or duplicate field names; `belongs_to` fields are omitted from `_schema` and rejected with `422` when `!TargetResource::can_view_any(user)`.
- **Resource limits:** `rules` is capped at `2048` bytes and `1..=10` rules, with string values up to `255` characters (`contains` up to `100` characters); enforced identically on `GET _rows/{resource}` and `GET _export/{resource}`.

:::cards
- tables/date-range-filter | DateRangeFilter | Inclusive from..to date range filter with quick presets and panel-timezone boundaries.
- tables/search-and-filters | Search and filters | Overview of accent-insensitive search, quick filters, and 422 validation rules.
:::
