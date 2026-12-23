---
title: Inline cell editing
navTitle: Inline cell editing
groupTitle: Guides
description: Enable ->editable() on TextColumn, NumberColumn, MoneyColumn, and BadgeColumn in PHP for single-cell Popover edits enforced by Policy::update, disabledWhen, Resource::rules(), and inScope.
order: 51.5
---

The four most common list columns — `TextColumn`, `NumberColumn`, `MoneyColumn`, and `BadgeColumn` — support `->editable()` so operators can update a single field directly from the table without leaving the list page. At rest, table rows stay clean as static text, formatted money, or `StatusBadge` pills; hovering or focusing a cell listed in `row._can.editable_columns` reveals a subtle dashed frame that opens a controlled `Popover` with explicit `Cancel` and `Save` actions (`Enter` to save, `Esc` to cancel).

`ToggleColumn` is editable too, without a dialog: see [ToggleColumn](tables/toggle-column).

:::showcase table-inline-edit

## Declaring `->editable()` columns {#declaring}

Chain `->editable()` on a column inside `Resource::table()`. At boot, Tinoleaf pairs the column with the same-named field in `Resource::form()` to inherit its input constraints (`required`, `min`, `max`, `step`, `maxLength`, `options`), `disabledWhen` / `visibleWhen` conditions, and the merged `Form` + `Resource::rules($record)` validation rules:

{{php-snippet:product-inline-edit}}

For `BadgeColumn`, the `Popover` dropdown defaults to the static choices of the matching `Select` or `Radio` field in `form()`. Call `->editableOptions([...])` to restrict inline transitions to a subset of those choices:

```php check="BadgeColumn,Color,label,option,editableOptions"
BadgeColumn::make('status')
    ->label('Status')
    ->option('new', 'Pending', Color::Warning)
    ->option('ship', 'Shipping', Color::Info)
    ->option('paid', 'Paid', Color::Success)
    ->option('cancel', 'Cancelled', Color::Neutral)
    ->editableOptions([
        'new' => 'Pending',
        'ship' => 'Shipping',
        'paid' => 'Paid',
    ]);
```

## Boot-time validation (`Panel::check`) {#panel-check}

`Panel::check()` refuses to boot if an `->editable()` column violates any safety invariant:

- The column is the model primary key, uses `->belongsTo(..)` / `->relationship(..)`, or defines `->url(..)` / `->download()`.
- The column is listed in `Resource::sensitiveFields()` / `$record->getHidden()` or has no matching non-statically-disabled field of a compatible kind in `Resource::form()`.
- A `BadgeColumn` targets a server-backed `Select` (`relationship` / `optionsUsing`), or `->editableOptions(..)` is empty or contains a value outside the form field's static choices.
- `->editable()` is used on a `TableWidget`, a custom `RelationManager` table, or a `CustomPage` `PageTable` (inherited relation tables automatically strip `editable`).

## Per-row authorization and `PATCH /_cell` {#security}

For every row in `_rows`, the server computes `row._can.editable_columns`, automatically omitting columns when the row is soft-deleted, `!Policy::update($user, $record)`, or the matching form field is locked by `disabledWhen` or hidden by `visibleWhen` on that row's current state.

Submitting the `Popover` sends `PATCH {path}/_records/{resource}/{key}/_cell` with `{ "column": "<field>", "value": <scalar> }`. The handler enforces a strict security order:

1. Verify authentication (`401`), panel access, and `Policy::viewAny` (`403`).
2. Load the live (`deleted_at IS NULL`) record through `Resource::query($user)` — out-of-scope or trashed records return `404`.
3. Check `Policy::update($user, $record)` **before** parsing or validating the request body (`403` always beats `400` / `422`).
4. Verify `column` is allowlisted with `->editable()` on `Resource::table()` and re-evaluate `disabledWhen` and `visibleWhen` against the stored record (`422` if locked or hidden).
5. Merge only the edited column into the held form state and validate via the merged `Form` + `Resource::rules($record)` ruleset (`422 ValidationError` renders inline inside the open `Popover`, while many-to-many join rows and `Repeater` items remain untouched).
6. Persist inside a database transaction (running `mutateFormDataBeforeSave` and `afterSave` hooks) and re-check `Resource::query($user)`: if the new value moves the record out of the user's scope, the transaction **rolls back** and returns `403`.

## Testing {#testing}

```php check="Json,Saved"
$this->actingAs($admin)
    ->patchJson("/admin/_records/products/{$cake->id}/_cell", [
        'column' => 'price',
        'value' => -5000,
    ])
    ->assertStatus(422);

$response = $this->actingAs($admin)
    ->patchJson("/admin/_records/products/{$cake->id}/_cell", [
        'column' => 'price',
        'value' => 415000,
    ])
    ->assertOk();
$saved = Json::decode(Saved::class, $response->getContent());
```

:::cards
- tables/columns | Columns | Reference all seven PHP table column builders.
- forms/fields | Form fields | Lock or hide inline-editable cells per row with `disabledWhen` and `visibleWhen`.
:::
