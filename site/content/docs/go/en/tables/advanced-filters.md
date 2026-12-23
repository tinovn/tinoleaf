---
title: Sentence advanced filters
navTitle: Advanced filters
groupTitle: Filters
description: Compose up to 10 flat all/any natural-language conditions inside the Filters button on Go tables with WhereGroup SQL scope isolation and sensitive-field guards.
order: 50.9
---

`(*Table).AdvancedFilters()` enables a sentence-based advanced filter builder (`?rules=<FilterQuery JSON>`) directly inside `FilterBar`'s **"Filters"** popover while keeping 100% table width. Operators compose up to 10 `all (and)` or `any (or)` rules read as natural Vietnamese or English sentences, rendered as removable chips below the toolbar and synced to the URL.

:::showcase filter-advanced

## Usage {#usage}

Call `.AdvancedFilters()` to derive filterable fields automatically from non-sensitive table columns and filters, pairing `.AdvancedFilterField(..)` for off-table fields (such as `o.Note` in Go Shop):

{{go-snippet:order-advanced-filters}}

To expose an explicit allowlist without auto-deriving from table columns, pass fields to `.AdvancedFilterFields(...)`:

```go check="NewTable,AdvancedFilterFields,NewMoneyFilterField,NewBelongsToFilterField,NewSelectFilterField,Option,NewTextFilterField,NewBooleanFilterField,Label"
tinoleaf.NewTable().AdvancedFilterFields(
	tinoleaf.NewMoneyFilterField(&o.Total).Label("Total"),
	tinoleaf.NewBelongsToFilterField(&o.CustomerID, func(c *models.Customer) *string { return &c.Name }).Label("Customer"),
	tinoleaf.NewSelectFilterField(&o.Status).Label("Status").Option("new", "Pending").Option("paid", "Paid"),
	tinoleaf.NewTextFilterField(&o.Note).Label("Note"),
	tinoleaf.NewBooleanFilterField(&p.IsVisible).Label("Visible"),
)
```

## Field kinds and operator matrix {#operator-matrix}

The server validates `rule.field` against `Table.advanced_filters` and `rule.op` against the field's `FilterFieldKind` (`422` under `errors.rules` on mismatch):

| Kind (`kind`) | `*tinoleaf.FilterField` constructor | Allowed operators (`op`) |
| --- | --- | --- |
| `text` | `NewTextFilterField`, `NewBelongsToFilterField` | `eq`, `neq`, `contains` (Vietnamese accent-insensitive), `is_empty`, `is_not_empty` |
| `number` | `NewNumberFilterField` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `money` | `NewMoneyFilterField` (`.Currency("VND")`) | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `date` | `NewDateFilterField` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty`, `today`, `past`, `upcoming`, `next_days` |
| `select` | `NewSelectFilterField` (`.Option(..)`) | `eq` (must belong to `options`), `neq`, `is_empty`, `is_not_empty` |
| `boolean` | `NewBooleanFilterField` | `eq` (`true` / `false`) |

### Relative to today (`today`, `past`, `upcoming`, `next_days`) {#relative-to-today}

`date` fields have four more operators that need no fixed date, so a saved shortcut such as "Expires in the next 7 days" is right on whatever day it is opened:

| Operator | Label | Matching records |
| --- | --- | --- |
| `today` | is today | Today |
| `past` | has passed | Before today |
| `upcoming` | is upcoming | Today or later |
| `next_days` (`value` from `1` to `3650`) | in the next N days | From today to the end of the Nth day after today |

The browser sends only the operator name and the number of days. The server works out "today" in the panel's timezone, so at 01:30 on 24 December in Vietnam it is 24 December, although it is still the 23rd in UTC. On a column with a time, the whole of today belongs to `today` and `upcoming`, including the hours already gone. Using these operators on a field that is not a `date` returns `422`.

## Security and `WhereGroup` isolation {#security}

- **Never widens `Resource.Query(ctx, user)`:** the entire `rules` group is wrapped inside one `q.WhereGroup(...)` call applied after `Query(ctx, user)` and soft-delete `deleted_at` clauses. `match: "any"` (`OR`) can never leak out-of-scope or trashed rows.
- **Sensitive-field blocklist and `belongs_to` policy checks:** `tinoleaf.New` fails startup on sensitive fields (`password`, `remember_token`, `two_factor_*`, ...) or duplicate names; `belongs_to` fields are hidden from `_schema` and rejected with `422` when `TargetResource.CanViewAny` denies access.
- **Resource limits:** `rules` is capped at `2048` bytes and `1..=10` rules, with string values up to `255` characters (`contains` up to `100` characters); enforced identically on `GET _rows/{resource}` and `GET _export/{resource}`.

:::cards
- tables/date-range-filter | DateRangeFilter | Inclusive from..to date range filter with quick presets and panel-timezone boundaries.
- tables/search-and-filters | Search and filters | Overview of accent-insensitive search, quick filters, and 422 validation rules.
:::
