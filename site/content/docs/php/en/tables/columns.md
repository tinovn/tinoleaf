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
| `TextColumn::make('name')` | String / foreign key | `->searchable()`, `->description('email')`, `->mono()`, `->copyable()`, `->limit(40)`, `->relationship(Model::class, 'name')`, `->url(..)`, `->download()` |
| `MoneyColumn::make('price')` | Minor-unit integer | `->currency('VND')`, `->decimals(2)` |
| `NumberColumn::make('stock')` | Integer / float | `->decimals(2)`, `->suffix('pcs')` |
| `BadgeColumn::make('status')` | Status string / enum | `->option($value, $label, Color::...)`, `->options([...])` |
| `ToggleColumn::make('is_visible')` | Boolean | Read-only boolean indicator |
| `DateColumn::make('placed_at')` | Date / timestamp | `->date()` or `->datetime()` (infers `'date'` from `date` `$casts`) |
| `ImageColumn::make('image_path')` | Storage key string | `->circular()` (`rounded: "full"`), loads same-origin thumbnails from `Row.media` |

## Secondary lines and copyable codes {#descriptions-and-codes}

`TextColumn::description` displays a second column from the same row underneath the primary value (such as email below customer name in `CustomerResource`), while `->mono()` and `->copyable()` format codes like order numbers and SKUs:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/CustomerResource.php" check="Table,TextColumn,BadgeColumn,SelectFilter,SortDirection,CsvExport,Color"
Table::make()
    ->column(TextColumn::make('name')->label('Customer')->description('email')->searchable()->sortable())
    ->column(
        BadgeColumn::make('tier')
            ->label('Tier')
            ->option('vip', 'VIP', Color::Success)
            ->option('regular', 'Regular', Color::Neutral)
    )
    ->filter(
        SelectFilter::make('tier')
            ->label('Tier')
            ->option('vip', 'VIP')
            ->option('regular', 'Regular')
            ->chips()
    )
    ->defaultSort('name', SortDirection::Asc)
    ->viewAction()
    ->editAction()
    ->deleteAction()
    ->bulkDeleteAction()
    ->exportCsv(
        CsvExport::make()
            ->filename('khach-hang.csv')
            ->canExport([CustomerPolicy::class, 'viewAny']),
    );
```

> [!NOTE]
> The table search box queries columns marked `->searchable()`. A column attached only via `->description(..)` is not searched automatically — declare SKU as its own `->searchable()` column (with `->hideBelow(Breakpoint::Md)` on mobile) when users need to search by SKU.

## Colored status badges {#badge-columns}

`BadgeColumn` maps stored string or enum values to localized labels and semantic `Color` cases (`Color::Success`, `Color::Warning`, `Color::Danger`, `Color::Info`, `Color::Neutral`):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="BadgeColumn,label,option,Color"
BadgeColumn::make('status')
    ->label('Status')
    ->option('new', 'Pending', Color::Warning)
    ->option('ship', 'Shipping', Color::Info)
    ->option('paid', 'Paid', Color::Success)
    ->option('cancel', 'Cancelled', Color::Danger)
    ->option('refund', 'Refunded', Color::Neutral);
```

## Responsive hiding {#responsive-hiding}

Call `->hideBelow(Breakpoint::Md)` (hides below `768 px`) or `->hideBelow(Breakpoint::Lg)` (hides below `1024 px`) on secondary columns so narrow viewports stay clean without horizontal overflow.

:::cards
- tables/search-and-filters | Search and filters | Combine searchable text columns with `SelectFilter` and `TernaryFilter`.
- reference/icons-and-colors | Icons, colors and layout tokens | Browse all `Color` and `Breakpoint` enum cases.
:::
