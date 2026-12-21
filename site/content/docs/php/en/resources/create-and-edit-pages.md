---
title: Create and edit pages
navTitle: Create and edit pages
description: Use Resource::rules(), automatic sometimes injection on partial PATCH updates, mutateFormDataBefore* hooks, custom deleteRecord() 409 guards, and draft-safe sessions in PHP.
order: 33
---

Create (`{path}/{slug}/create`) and edit (`{path}/{slug}/{key}/edit`) pages render `Resource::form()`, while writes flow through `rules()`, `mutateFormDataBeforeCreate()`, `mutateFormDataBeforeSave()`, `createRecord()`, `updateRecord()`, and `deleteRecord()`.

## Shared `rules()` for create and partial `PATCH` {#validation-rules}

Declare Laravel `Validator` rules in `Resource::rules(?Model $record = null)`. `$record` is `null` on `POST` and holds the loaded model on `PATCH`, letting `Rule::unique(...)->ignore($record)` work in one method:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Resource,Rule,Model"
public static function rules(?Model $record = null): array
{
    return [
        'category_id' => ['required', 'integer', Rule::exists('categories', 'id')],
        'name' => ['required', 'string', 'max:255'],
        'sku' => ['required', 'string', 'max:255', Rule::unique('products', 'sku')->ignore($record)],
        'price' => ['required', 'integer', 'min:0'],
        'compare_price' => ['nullable', 'integer', 'min:0'],
        'stock' => ['sometimes', 'integer', 'min:0'],
        'is_visible' => ['sometimes', 'boolean'],
        'description' => ['nullable', 'string', 'max:10000'],
    ];
}
```

- On `PATCH {path}/_records/{slug}/{key}`, the renderer **sends only modified fields**. `Resource::updateRules(Model $record)` automatically prepends `'sometimes'` to each top-level key from `rules($record)` so omitted columns stay untouched.
- Override `createRules()` or `updateRules(Model $record)` directly if create and edit require distinct rule sets.

## Mutating validated data before persistence {#mutate-data}

Override `mutateFormDataBeforeCreate()` or `mutateFormDataBeforeSave()` to inject defaults, generate `Repeater` item keys, or normalize strings after `Validator` succeeds:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Resource,Authenticatable,Model"
public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
{
    return [
        'is_visible' => true,
        'stock' => 0,
        ...$data,
    ];
}

public static function mutateFormDataBeforeSave(Model $record, array $data, Authenticatable $user): array
{
    if (isset($data['sku']) && is_string($data['sku'])) {
        $data['sku'] = strtoupper(trim($data['sku']));
    }

    return $data;
}
```

## Eloquent persistence and custom `deleteRecord()` {#persistence}

- **Eloquent instance saves:** `createRecord()` and `updateRecord()` assign declared fields on the model and call `$record->save()` inside the transaction, preserving observers, events, casts, and timestamps.
- **Business delete guards:** override `deleteRecord(Model $record, Authenticatable $user)` to reject deletes with `409 Conflict` when dependent records exist:

```php file="app/Tinoleaf/Admin/Resources/CategoryResource.php" check="Resource,Model,Authenticatable"
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

public static function deleteRecord(Model $record, Authenticatable $user): void
{
    /** @var \App\Models\Category $record */
    $count = $record->products()->count();
    if ($count > 0) {
        throw new ConflictHttpException("Cannot delete a category with {$count} products.");
    }

    $record->delete();
}
```

## Edit permissions and browser session safety {#session-safety}

- **Edit page gate:** `{path}/{slug}/{key}/edit` requires `viewAny`, `view($record)`, and `update($record)` (users with only `view` receive `403`).
- **Pre-write account check:** before any `POST`, `PATCH`, or `DELETE`, the renderer checks `GET {path}/_me` and reloads if another tab switched accounts.
- **Draft preservation on `401`:** if a session expires while a form has unsaved edits, the renderer preserves field values and opens a sign-in tab so work is never lost.
- **Isolated relation managers:** `relations()` render outside `</form>` on edit pages, so child CRUD modals never disturb unsaved parent edits.

:::cards
- resources/relation-managers | Relation managers | Attach `HasManyRelation` and `BelongsToManyRelation` below edit pages.
- forms | Forms | Structure `Section`, `Tab`, `Fieldset`, and 15 input components.
- forms/validation | Validation | Details on `rules()`, `createRules()`, `updateRules()`, and localized error messages.
:::
