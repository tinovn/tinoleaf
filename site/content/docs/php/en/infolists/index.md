---
title: Infolists
navTitle: Overview
sectionTitle: Infolists
description: Declare read-only record detail layouts in PHP with Infolist, InfolistSection, aside cards, and eight fluent Entry builders in Tinoleaf\Infolists.
order: 55
---

`Resource::infolist(Infolist $infolist)` returns an `Infolist` describing the cards and read-only entries drawn on the record view page `{path}/{slug}/{key}`. Just like `Table` and `Form`, every entry takes a column name string (`TextEntry::make('code')`, `MoneyEntry::make('total')`), validated structurally at boot by `Panel::check()` and checked against live database tables by `php artisan tinoleaf:check`.

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="Infolist,InfolistSection,TextEntry,BadgeEntry,DateEntry,NumberEntry,MoneyEntry,Color"
use App\Models\Customer;
use Tinoleaf\Infolists\Entries\BadgeEntry;
use Tinoleaf\Infolists\Entries\DateEntry;
use Tinoleaf\Infolists\Entries\MoneyEntry;
use Tinoleaf\Infolists\Entries\NumberEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Schema\Color;

public static function infolist(Infolist $infolist): Infolist
{
    return $infolist
        ->columns(2)
        ->section(
            InfolistSection::make('Order details')
                ->columns(2)
                ->entry(TextEntry::make('code')->label('Order code')->mono()->copyable())
                ->entry(
                    TextEntry::make('customer_id')
                        ->label('Customer')
                        ->relationship(Customer::class, 'name')
                        ->placeholder('Walk-in customer')
                )
                ->entry(
                    BadgeEntry::make('status')
                        ->label('Status')
                        ->option('new', 'Pending', Color::Warning)
                        ->option('ship', 'Shipping', Color::Info)
                        ->option('paid', 'Completed', Color::Success)
                        ->option('cancel', 'Cancelled', Color::Danger)
                )
                ->entry(DateEntry::make('placed_at')->label('Placed at'))
                ->entry(
                    TextEntry::make('note')
                        ->label('Note')
                        ->placeholder('None')
                        ->columnSpanFull()
                )
        )
        ->section(
            InfolistSection::make('Order value')
                ->aside()
                ->entry(NumberEntry::make('items_count')->label('Items')->suffix('items'))
                ->entry(MoneyEntry::make('total')->label('Total'))
        );
}
```

## Infolist component library {#component-library}

:::gallery infolists

## Methods on `Infolist` {#infolist-methods}

| Method | Purpose |
| --- | --- |
| `Infolist::make()` | Start an empty single-column infolist |
| `->columns($n)` | Default number of entry columns inside main sections (`1`, `2`, or `3`; default `1`) |
| `->section($s)` / `->sections([...])` | Add one or more `InfolistSection` cards built with `InfolistSection::make('...')` |
| `->entry($e)` / `->entries([...])` | Append an entry to the last untitled, non-aside section (or create one) |
| `->isEmpty()` | Returns `true` when the infolist declares no entries |

## Organizing cards with `InfolistSection` {#infolist-section}

`InfolistSection::make` groups entries into cards following the detail page pattern:

- **Main column and `->aside()` sidebar:** when an infolist has both main sections and at least one `->aside()` section, the renderer arranges them in a two-column split grid that stacks cleanly on mobile viewports.
- **Key-value rows or 2–3 column grids:** a 1-column section (and `->aside()` by default) renders key-value rows separated by hairline dividers; 2- or 3-column sections render a responsive grid and honor `->columnSpanFull()` per entry.

```php check="Infolist,InfolistSection,TextEntry,MoneyEntry,columns,section,description,aside,entry,label,mono,copyable,columnSpanFull"
Infolist::make()
    ->columns(2)
    ->section(
        InfolistSection::make('Order details')
            ->description('Read-only summary of the order.')
            ->entry(TextEntry::make('code')->label('Order code')->mono()->copyable())
            ->entry(TextEntry::make('note')->label('Note')->columnSpanFull())
    )
    ->section(
        InfolistSection::make('Order value')
            ->aside()
            ->entry(MoneyEntry::make('total')->label('Total'))
    );
```

| Method on `InfolistSection` | Purpose |
| --- | --- |
| `InfolistSection::make($title)` | Create a titled section card (`''` for an untitled card) |
| `->description($text)` | Optional subtitle under the section title |
| `->aside()` | Place the section in the narrow right-hand column |
| `->columns($n)` | Override entry columns (`1`, `2`, or `3`) for this section |
| `->entry($e)` / `->entries([...])` | Append any of the eight `Entry` builders (`TextEntry`, `NumberEntry`, `MoneyEntry`, `BadgeEntry`, `BooleanEntry`, `DateEntry`, `ImageEntry`, `JsonEntry`) in declaration order |

## Startup checks (`Panel::check`) {#boot-checks}

When the panel boots, `Panel::check()` enforces two infolist invariants automatically:

1. Every `TextEntry::make(..)->relationship(..)` must target a model registered as a `Resource` in the same panel.
2. Any resource whose `Table` calls `->viewAction()` must declare a non-empty `infolist()`; otherwise boot fails with a clear error message.

:::cards
- resources/view-page | View page | Route `{path}/{slug}/{key}`, `viewAction()`, `_infolist` endpoint, and `Policy::view` enforcement.
- infolists/text-entry | TextEntry | Read-only text with monospace, copy button, placeholder, and `belongs_to` titles.
- infolists/badge-entry | BadgeEntry | Status pills mapping raw values to five semantic colors.
- infolists/image-entry | ImageEntry | Read-only same-origin image or image grid with a lightbox Dialog.
- forms/json-input | JsonInput & JsonEntry | Edit and display 2-space formatted JSON values on forms and infolists.
- resources/authorization | Authorization | Coordinate `viewAny`, `view`, `update`, and `delete` on Laravel Policies.
:::
