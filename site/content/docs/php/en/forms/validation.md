---
title: Validation
navTitle: Validation
groupTitle: Guides
description: Validate create and partial update payloads on the PHP server with Resource::rules(), Laravel Validator, Rule::unique()->ignore($record), and relationship scope checks.
order: 43
---

Validation rules live in `Resource::rules(?Model $record = null): array` (or separately in `createRules()` / `updateRules(Model $record)`), ensuring Laravel `Validator` enforces every rule on the server after Policy authorization (`403` always wins over `422`).

## Create rules and optional defaults {#create-input}

`POST {path}/_records/{resource}` runs `createRules()` (defaulting to `rules(null)`), transforms the payload with `mutateFormDataBeforeCreate($data, $user)`, and persists via `createRecord($data, $user)`:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,TextInput,MoneyInput,NumberInput,Toggle"
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;

public static function rules(?Model $record = null): array
{
    return [
        'category_id' => ['required', 'integer', Rule::exists('categories', 'id')],
        'name' => ['required', 'string', 'max:255'],
        'sku' => ['required', 'string', 'max:255', Rule::unique('products', 'sku')->ignore($record)],
        'price' => ['required', 'integer', 'min:0'],
        'stock' => ['sometimes', 'integer', 'min:0'],
        'is_visible' => ['sometimes', 'boolean'],
    ];
}

public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
{
    return [
        'is_visible' => true,
        'stock' => 0,
        ...$data,
    ];
}
```

Use `'sometimes'` on fields like `stock` and `is_visible` and merge defaults before `...$data` inside `mutateFormDataBeforeCreate` so omitted fields get defaults while an explicit `false` or `0` is preserved.

## Partial updates with `updateRules` {#update-input}

On `PATCH {path}/_records/{resource}/{key}`, the renderer submits only changed fields. `Resource::updateRules(Model $record)` automatically prepends `'sometimes'` to each top-level field from `rules($record)`, so one `rules(?Model $record = null)` method covers both create and partial edit, using `Rule::unique('products', 'sku')->ignore($record)` to ignore the edited record's own key:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,Textarea,Condition"
public static function rules(?Model $record = null): array
{
    return [
        'category_id' => ['required', 'integer', Rule::exists('categories', 'id')],
        'name' => ['required', 'string', 'max:255'],
        'sku' => ['required', 'string', 'max:255', Rule::unique('products', 'sku')->ignore($record)],
        'price' => ['required', 'integer', 'min:0'],
        'compare_price' => ['nullable', 'integer', 'min:0'],
        'on_sale' => ['sometimes', 'boolean'],
        'sale_price' => ['nullable', 'integer', 'min:0'],
        'hidden_reason' => ['nullable', 'string', 'max:500'],
    ];
}
```

## Scoped relationship validation and `422` error display {#relationship-validation}

- **Scoped `belongs_to` check:** alongside `Rule::exists('categories', 'id')`, Tinoleaf verifies that any foreign key submitted for a `->relationship(..)` field is reachable through the target resource's `Policy::viewAny` and `Resource::query($user)`. Submitting an out-of-scope ID returns a `422` error on that field (`"Lựa chọn này không có trong danh sách."` in `Locale::Vi`).
- **Field-level error messages:** failed validation returns `422 ValidationError`. The renderer displays per-field messages beneath each matching control and hides the generic English top-level summary.

:::cards
- resources/create-and-edit-pages | Create and edit pages | Wire validated data through `mutateFormDataBeforeCreate`, `createRecord`, and `updateRecord`.
- resources/scoping | Row scoping | See how post-write transaction checks prevent records from escaping `Resource::query($user)`.
:::
