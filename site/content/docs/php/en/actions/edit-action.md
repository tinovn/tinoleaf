---
title: EditAction
navTitle: EditAction
groupTitle: Row actions
description: Row action opening the record edit page on PHP tables, gated per row by Policy::update and re-verified on the server.
order: 60.1
---

`Table::editAction()` attaches an **Edit** entry to each row's action menu on a resource list table. The renderer displays it only on rows where `_can.update == true` in `GET {path}/_rows/{resource}`, while the server independently checks `Policy::view` and `Policy::update` when loading the edit form and before validating `PATCH` payloads.

:::showcase action-edit

## Usage {#usage}

```php check="Table,TextColumn,MoneyColumn,column,label,sortable,editAction"
Table::make()
    ->column(TextColumn::make('name')->label('Product')->sortable())
    ->column(MoneyColumn::make('price')->label('Price')->sortable())
    ->editAction();
```

## Options {#options}

### `Table::editAction` {#table-edit-action}

Appends `RowActionType::Edit` to `Table`.

```php check="Table,editAction"
Table::make()->editAction();
```

### `Policy::update` and `Policy::view` {#can-update}

`ProductPolicy::update(User $user, Product $record): bool` sets `_can.update` on each projected row and guards `PATCH {path}/_records/{resource}/{key}` with `403` before Laravel `Validator` runs. Opening `{path}/{slug}/{key}/edit` loads the record through `Resource::query($user)` and verifies `viewAny`, `view($record)`, and `update($record)`.

```php check="Table,editAction"
// app/Policies/ProductPolicy.php
public function update(User $user, Product $product): bool
{
    return $user->is_admin;
}

// Inside ProductResource::table(Table $table)
$table->editAction();
```

### `Resource::updateRules` and `Resource::updateRecord` {#update-with}

`PATCH {path}/_records/{resource}/{key}` automatically prepends `'sometimes'` to each top-level field from `rules($record)` via `updateRules($record)`, applies `mutateFormDataBeforeSave($record, $data, $user)`, and executes `updateRecord($record, $data, $user)` inside a `DB::transaction`. If the saved record falls outside `Resource::query($user)`, Tinoleaf rolls back the transaction and responds with `403`.

```php check="Form,MoneyInput,label"
public static function form(Form $form): Form
{
    return $form->field(MoneyInput::make('price')->label('Price'));
}

public static function rules(?Model $record = null): array
{
    return [
        'price' => ['required', 'integer', 'min:0'],
    ];
}
```

## Testing {#testing}

```php check="Json,Rows"
$response = $this->actingAs($admin)->getJson('/admin/_rows/products')->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());

$this->actingAs($viewer)
    ->patchJson('/admin/_records/products/1', ['price' => 120000])
    ->assertForbidden();
```

:::cards
- actions/delete-action | DeleteAction | Single-record delete action with a confirmation dialog.
- resources/create-and-edit-pages | Create and edit pages | How `rules()`, relationship checks, and post-write scope guards work.
:::
