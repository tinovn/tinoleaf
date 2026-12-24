---
title: Columns
navTitle: Columns
groupTitle: Guides
description: Reference all seven typed Rust column builders, two-line descriptions, colored status badges, same-origin thumbnails, and responsive Breakpoint hiding.
order: 51
---

Every column builder takes a typed `laravel::model::Column<M, T>` and shares `.label(..)`, `.sortable()`, and `.hide_below(Breakpoint::Md | Breakpoint::Lg | Breakpoint::Xl)`.

## All seven column builders {#column-builders}

| Builder | Column bound | Specific options |
| --- | --- | --- |
| `TextColumn` | Any column `T` | `.searchable()`, `.description(Model::col)`, `.mono()`, `.copyable()`, `.relationship(Related::title)`, `.editable()` |
| `MoneyColumn` | `IntegerValue` | `.currency("VND")`, `.decimals(u8)`, `.editable()` |
| `NumberColumn` | `NumberValue` | `.decimals(u8)`, `.suffix("cái")`, `.editable()` |
| `BadgeColumn` | Any column `T` | `.option(value, label, Color)`, `.editable()`, `.editable_options(..)` |
| `ToggleColumn` | `BoolValue` | Read-only boolean indicator |
| `DateColumn` | `TemporalValue` | Automatic `"date"` (`civil::Date`) or `"datetime"` (`Timestamp`) formatting |
| `ImageColumn` | `TextValue` (`String`, `Option<String>`) | `.circular()` (`rounded: "full"`), loads same-origin thumbnails from `Row.media` |

## Secondary lines and copyable codes {#descriptions-and-codes}

`TextColumn::description` displays a second column from the same row underneath the primary text (such as a customer's email below their name in `CustomerResource`), while `.mono()` and `.copyable()` format codes like order numbers or SKUs:

{{snippet:customer-table}}

> [!NOTE]
> The table search box queries columns marked `.searchable()`. A column attached only via `.description(..)` is not searched automatically—if users need to search by SKU as well as product name, declare SKU as its own `.searchable()` column (and use `.hide_below(Breakpoint::Md)` on narrow screens).

## Colored status badges {#badge-columns}

`BadgeColumn` maps stored string or enum values to localized labels and semantic `Color` tokens (`Color::Success`, `Warning`, `Danger`, `Info`, `Neutral`), ensuring status is communicated by clear text rather than color alone:

{{snippet:order-badge}}

## Responsive hiding {#responsive-hiding}

Call `.hide_below(Breakpoint::Md)` (hides below `768 px`) or `.hide_below(Breakpoint::Lg)` (hides below `1024 px`) on secondary columns so mobile viewports stay clean without horizontal overflow. For a table that is still too wide on a laptop, `.hide_below(Breakpoint::Xl)` leaves the column out below `1280 px`: it stays on the cards that phones show below `768 px`, in the CSV file, and in the column menu, where a user can turn it on for this browser. These widths are for table columns only; the grid of a form has its own `columns` and `span`.

:::cards
- tables/inline-editing | Inline cell editing | Enable `.editable()` on `TextColumn`, `NumberColumn`, `MoneyColumn`, and `BadgeColumn`.
- tables/customizing-tables | Customizing tables | Let users toggle column visibility, reorder columns, and switch row density.
- tables/search-and-filters | Search and filters | Combine searchable text columns with `SelectFilter` and `TernaryFilter`.
- reference/icons-and-colors | Icons, colors and layout tokens | See all `Color` and `Breakpoint` enum values.
:::
