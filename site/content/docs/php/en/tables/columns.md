---
title: Columns
navTitle: Columns
groupTitle: Guides
description: Reference all seven PHP column builders, two-line descriptions, colored status badges, same-origin thumbnails, and responsive Breakpoint hiding.
order: 51
---

Every column builder in `Tinoleaf\Tables\Columns` starts with `::make($column)` and shares `->label(..)`, `->sortable()`, and `->hideBelow(Breakpoint::Md | Breakpoint::Lg)` (`ImageColumn` is intentionally not sortable).

## All seven column builders {#column-builders}

| Builder | Column value type | Specific options |
| --- | --- | --- |
| `TextColumn::make('name')` | String / foreign key | `->searchable()`, `->description('email')`, `->mono()`, `->copyable()`, `->limit(40)`, `->relationship(Model::class, 'name')`, `->url(..)`, `->download()`, `->editable()` |
| `MoneyColumn::make('price')` | Minor-unit integer | `->currency('VND')`, `->decimals(2)`, `->editable()` |
| `NumberColumn::make('stock')` | Integer / float | `->decimals(2)`, `->suffix('pcs')`, `->editable()` |
| `BadgeColumn::make('status')` | Status string / enum | `->option($value, $label, Color::...)`, `->options([...])`, `->editable()`, `->editableOptions([...])` |
| `ToggleColumn::make('is_visible')` | Boolean | Read-only boolean indicator |
| `DateColumn::make('placed_at')` | Date / timestamp | `->date()` or `->datetime()` (infers `'date'` from `date` `$casts`) |
| `ImageColumn::make('image_path')` | Storage key string | `->circular()` (`rounded: "full"`), loads same-origin thumbnails from `Row.media` |

## Secondary lines and copyable codes {#descriptions-and-codes}

`TextColumn::description` displays a second column from the same row underneath the primary value (such as email below customer name in `CustomerResource`), while `->mono()` and `->copyable()` format codes like order numbers and SKUs:

{{php-snippet:customer-table}}

> [!NOTE]
> The table search box queries columns marked `->searchable()`. A column attached only via `->description(..)` is not searched automatically — declare SKU as its own `->searchable()` column (with `->hideBelow(Breakpoint::Md)` on mobile) when users need to search by SKU.

## Colored status badges {#badge-columns}

`BadgeColumn` maps stored string or enum values to localized labels and semantic `Color` cases (`Color::Success`, `Color::Warning`, `Color::Danger`, `Color::Info`, `Color::Neutral`):

{{php-snippet:order-badge}}

## Responsive hiding {#responsive-hiding}

Call `->hideBelow(Breakpoint::Md)` (hides below `768 px`) or `->hideBelow(Breakpoint::Lg)` (hides below `1024 px`) on secondary columns so narrow viewports stay clean without horizontal overflow.

:::cards
- tables/inline-editing | Inline cell editing | Enable `->editable()` on `TextColumn`, `NumberColumn`, `MoneyColumn`, and `BadgeColumn`.
- tables/customizing-tables | Customizing tables | Let users toggle column visibility, reorder columns, and switch row density.
- tables/search-and-filters | Search and filters | Combine searchable text columns with `SelectFilter` and `TernaryFilter`.
- reference/icons-and-colors | Icons, colors and layout tokens | Browse all `Color` and `Breakpoint` enum cases.
:::
