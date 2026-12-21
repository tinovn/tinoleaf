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
| `date` | `FilterField::date` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `select` | `FilterField::select` (`.options(..)`) | `eq` (must belong to `options`), `neq`, `is_empty`, `is_not_empty` |
| `boolean` | `FilterField::boolean` | `eq` (`true` / `false`) |

## Security and SQL parenthesization {#security}

- **Never widens `Resource::query(user)`:** all `rules` are wrapped in one parenthesized group `AND (rule_1 OR rule_2 ...)` applied after `R::query(user)` and soft-delete `deleted_at` clauses. `match: "any"` (`OR`) can never leak out-of-scope or trashed rows.
- **Sensitive-column blocklist and `belongs_to` policy checks:** `Panel::check` fails startup on sensitive fields (`password`, `remember_token`, `two_factor_*`, ...) or duplicate field names; `belongs_to` fields are omitted from `_schema` and rejected with `422` when `!TargetResource::can_view_any(user)`.
- **Resource limits:** `rules` is capped at `2048` bytes and `1..=10` rules, with string values up to `255` characters (`contains` up to `100` characters); enforced identically on `GET _rows/{resource}` and `GET _export/{resource}`.

:::cards
- tables/date-range-filter | DateRangeFilter | Inclusive from..to date range filter with quick presets and panel-timezone boundaries.
- tables/search-and-filters | Search and filters | Overview of accent-insensitive search, quick filters, and 422 validation rules.
:::
