---
title: View page
navTitle: View page
description: Enable read-only record pages at {path}/{slug}/{key} with Resource::infolist() and Table::viewAction() in PHP, projecting declared entries via _infolist under Policy::view.
order: 33.5
---

The view page (`{path}/{slug}/{key}`) displays a read-only record summary built from `Resource::infolist()`, completely separate from the edit `Resource::form()`. Users who hold `Policy::view` without `Policy::update` can inspect the record with zero form inputs or edit buttons rendered.

## Enable the view page on a resource {#enable-view}

Declare `infolist(Infolist $infolist): Infolist` and call `->viewAction()` on `table()`:

```php file="app/Tinoleaf/Admin/Resources/OrderResource.php" check="Infolist,InfolistSection,TextEntry,MoneyEntry,BadgeEntry,BooleanEntry,DateEntry,Color"
public static function infolist(Infolist $infolist): Infolist
{
    return $infolist
        ->columns(2)
        ->section(
            InfolistSection::make('Order details')
                ->columns(2)
                ->entry(TextEntry::make('code')->label('Order code')->mono()->copyable())
                ->entry(TextEntry::make('customer_id')->label('Customer')->relationship(Customer::class, 'name'))
                ->entry(DateEntry::make('placed_at')->label('Placed at'))
                ->entry(TextEntry::make('note')->label('Notes')->placeholder('No notes')->columnSpanFull()),
        )
        ->section(
            InfolistSection::make('Payment')
                ->aside()
                ->entry(MoneyEntry::make('total')->label('Total'))
                ->entry(
                    BadgeEntry::make('status')
                        ->label('Status')
                        ->option('new', 'Pending', Color::Warning)
                        ->option('paid', 'Paid', Color::Success)
                        ->option('cancel', 'Cancelled', Color::Danger),
                )
                ->entry(BooleanEntry::make('is_paid')->label('Paid')->trueLabel('Paid')->falseLabel('Unpaid')),
        );
}
```

Add `->viewAction()` to `Resource::table()`:

```php check="Table"
Table::make()
    // ...
    ->viewAction()
    ->editAction();
```

- If `infolist()` is empty, the view route stays disabled and row clicks open the edit page.
- Calling `->viewAction()` without a non-empty `infolist()` fails `Panel::check()` at `boot()`.

## Navigation and header controls {#navigation-controls}

- **From the list table:** when `viewAction()` is enabled and `_can.view === true`, clicking a row opens `{path}/{slug}/{key}`. If `_can.view` is `false`, clicks fall back to edit when `_can.update === true`.
- **On the view page:** the header shows breadcrumbs, the record title, any `headerActions()`, a **Delete** button (only when `can.delete === true`), and an **Edit** link to `{path}/{slug}/{key}/edit` (only when `can.update === true`).
- **Strictly read-only:** no form inputs or save bar render. Attached `relations()` render below in read-only mode unless `->allowOnView()` is enabled.

## Strict projection and authorization {#projection-auth}

| Endpoint | Authorization | Response |
| --- | --- | --- |
| `GET {path}/_schema?page={slug}/{key}` | panel + `viewAny` + `query($user)` + `view($record)` | `200 Page` (`kind: "view"`, includes `infolist` and `can`) |
| `GET {path}/_infolist/{slug}/{key}` | panel + `viewAny` + `query($user)` + `view($record)` | `200 InfolistRecord` (`key`, `data`, `can`) |

1. **Only declared infolist entries leave the server:** `_infolist` is separate from `_records`, so edit-only form fields and internal model attributes are never exposed.
2. **Scoped relationship titles:** `TextEntry::make('customer_id')->relationship(Customer::class, 'name')` resolves through `CustomerPolicy::viewAny($user)` and `CustomerResource::query($user)`, falling back to `null` (`placeholder` or `—`) if denied.
3. **Deny by default:** missing `viewAny` or `view` returns `403`; out-of-scope records or resources without an `infolist()` return `404`.

:::cards
- resources/relation-managers | Relation managers | Render `HasManyRelation` and `BelongsToManyRelation` below view pages.
- infolists | Infolists | Structure `InfolistSection`, `aside()` columns, and all eight entry types.
- resources/authorization | Resource authorization | Coordinate `viewAny`, `view`, `update`, and `delete` on Laravel Policies.
:::
