---
title: Columns
navTitle: Columns
groupTitle: Guides
description: Reference all seven typed Go column constructors, two-line descriptions, colored status badges, same-origin thumbnails, and responsive Breakpoint hiding.
order: 51
---

Every column constructor takes a typed field pointer into the prototype struct (`&p.Name`) and shares `.Label(..)`, `.Sortable()`, and `.HideBelow(schema.BreakpointMd | schema.BreakpointLg | schema.BreakpointXl)`.

## All seven column constructors {#column-builders}

| Constructor | Generic bound | Specific options |
| --- | --- | --- |
| `NewTextColumn(&p.Name)` | Any `*T` | `.Searchable()`, `.Description(&p.Other)`, `.Mono()`, `.Copyable()`, `.Relationship(func(*R) *V)`, `.Editable()` |
| `NewMoneyColumn(&p.Price)` | `IntegerValue` | `.Currency("VND")`, `.Decimals(uint8)`, `.Editable()` |
| `NewNumberColumn(&p.Stock)` | `NumberValue` | `.Decimals(uint8)`, `.Suffix("cái")`, `.Editable()` |
| `NewBadgeColumn(&o.Status)` | Any `*T` | `.Option(value, label, schema.Color)`, `.Editable()`, `.EditableOptions(..)` |
| `NewToggleColumn(&p.IsVisible)` | `BoolValue` | Read-only boolean indicator |
| `NewDateColumn(&o.PlacedAt)` | `TemporalValue` | Automatic `"date"` (`date.Date`) or `"datetime"` (`time.Time`) formatting |
| `NewImageColumn(&p.ImagePath)` | `TextValue` (`string`, `*string`) | `.Circular()` (`rounded: "full"`), loads same-origin thumbnails from `Row.Media` |

## Secondary lines and copyable codes {#descriptions-and-codes}

`TextColumn.Description` displays a second field from the same row underneath the primary value (such as email below customer name in `Customers()`), while `.Mono()` and `.Copyable()` format codes like order numbers and SKUs:

{{go-snippet:customer-table}}

> [!NOTE]
> The table search box queries columns marked `.Searchable()`. A field attached only via `.Description(..)` is not searched automatically—declare SKU as its own `.Searchable()` column (with `.HideBelow(schema.BreakpointMd)` on mobile) when users need to search by SKU.

## Colored status badges {#badge-columns}

`NewBadgeColumn` maps stored string or enum values to localized labels and semantic `schema.Color` tokens (`ColorSuccess`, `ColorWarning`, `ColorDanger`, `ColorInfo`, `ColorNeutral`):

{{go-snippet:order-badge}}

## Responsive hiding {#responsive-hiding}

Call `.HideBelow(schema.BreakpointMd)` (hides below `768 px`) or `.HideBelow(schema.BreakpointLg)` (hides below `1024 px`) on secondary columns so narrow viewports stay clean without horizontal overflow. For a table that is still too wide on a laptop, `.HideBelow(schema.BreakpointXl)` leaves the column out below `1280 px`: it stays on the cards that phones show below `768 px`, in the CSV file, and in the column menu, where a user can turn it on for this browser. These widths are for table columns only; the grid of a form has its own `columns` and `span`.

:::cards
- tables/inline-editing | Inline cell editing | Enable `.Editable()` on `TextColumn`, `NumberColumn`, `MoneyColumn`, and `BadgeColumn`.
- tables/customizing-tables | Customizing tables | Let users toggle column visibility, reorder columns, and switch row density.
- tables/search-and-filters | Search and filters | Combine searchable text columns with `NewSelectFilter` and `NewTernaryFilter`.
- reference/icons-and-colors | Icons, colors and layout tokens | Browse all `schema.Color` and `schema.Breakpoint` constants.
:::
