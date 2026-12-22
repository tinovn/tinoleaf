---
title: Create and edit pages
navTitle: Create and edit pages
description: Use Resource::rules(), automatic sometimes injection on partial PATCH updates, mutateFormDataBefore* hooks, custom deleteRecord() 409 guards, and draft-safe sessions in PHP.
order: 33
---

Create (`{path}/{slug}/create`) and edit (`{path}/{slug}/{key}/edit`) pages render `Resource::form()`, while writes flow through `rules()`, `mutateFormDataBeforeCreate()`, `mutateFormDataBeforeSave()`, `createRecord()`, `updateRecord()`, and `deleteRecord()`.

## Shared `rules()` for create and partial `PATCH` {#validation-rules}

Declare Laravel `Validator` rules in `Resource::rules(?Model $record = null)`. `$record` is `null` on `POST` and holds the loaded model on `PATCH`, letting `Rule::unique(...)->ignore($record->getKey())` work in one method:

{{php-snippet:product-input}}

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

{{php-snippet:category-delete}}

## Save and add another (`$createAnother`) {#save-and-add-another}

Set `protected static bool $createAnother = true;` on a `Resource` to add a secondary **Save and add another** action on `{path}/{slug}/create` whenever `Policy::create` allows the user (never emitted on `edit` or custom pages). Call `->keepOnCreateAnother()` on shared classification fields to retain their values across consecutive creates (supported on all 14 non-upload fields; rejected immediately on `FileUpload` and at boot by `Panel::check()` on sensitive or hidden columns):

```php check="Resource,createAnother,Select,relationship,keepOnCreateAnother"
protected static bool $createAnother = true;

Select::make('category_id')
    ->relationship(Category::class, 'name')
    ->keepOnCreateAnother();
```

After a `201` response, the renderer stays on the create screen, resets non-kept fields to their defaults, re-evaluates `visibleWhen` / `disabledWhen`, updates the clean baseline so navigating away immediately does not prompt, focuses the first field, and announces a status link to the newly created record.

## Edit permissions and browser session safety {#session-safety}

- **Edit page gate:** `{path}/{slug}/{key}/edit` requires `viewAny`, `view($record)`, and `update($record)` (users with only `view` receive `403`).
- **Pre-write account check:** before any `POST`, `PATCH`, or `DELETE`, the renderer checks `GET {path}/_me` and blocks saving with a reload prompt if another tab switched accounts.
- **Draft preservation on `401`:** if a session expires while a form has unsaved edits or pending uploads, the renderer preserves field values, shows a warning banner with a new-tab sign-in link, and on window focus verifies `GET {path}/_me` (plus active `ContextPicker` state when configured) and refreshes CSRF so the user can press Save immediately.
- **Isolated relation managers:** `relations()` render outside `</form>` on edit pages, so child CRUD modals never disturb unsaved parent edits.

:::cards
- resources/relation-managers | Relation managers | Attach `HasManyRelation` and `BelongsToManyRelation` below edit pages.
- forms | Forms | Structure `Section`, `Tab`, `Fieldset`, and 15 input components.
- forms/validation | Validation | Details on `rules()`, `createRules()`, `updateRules()`, and localized error messages.
:::
