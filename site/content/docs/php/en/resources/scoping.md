---
title: Row scoping
navTitle: Row scoping
description: Restrict which records each user may read, select across relationships, or write using Resource::query($user) and transactional post-write verification in PHP.
order: 35
---

`public static function query(Authenticatable $user): Builder` is an `abstract` method required on every `Tinoleaf\Resource`. Every Tinoleaf read and write executes through this Eloquent `Builder`.

## Full-table or user-scoped queries {#declare-query}

When authorized users may access all records, return `Product::query()` as in `php/examples/shop`:

{{php-snippet:product-access}}

When staff or branch accounts should only see their own slice of data, add a `where(...)` clause keyed off `$user`:

```php file="app/Tinoleaf/Admin/Resources/OrderResource.php" check="Resource,Authenticatable,Builder"
public static function query(Authenticatable $user): Builder
{
    /** @var \App\Models\User $user */
    if ($user->is_admin) {
        return Order::query();
    }

    return Order::query()->where('store_id', $user->store_id);
}
```

## Everywhere `Resource::query($user)` applies {#scope-coverage}

1. **List page and search (`GET _rows/{slug}`):** pagination, accent-insensitive Vietnamese search, filters, and sorting all chain onto `query($user)`.
2. **View, edit, update, and single delete:** key lookups always run through `query($user)`. Out-of-scope keys return `404` identically to missing records.
3. **Bulk actions and custom actions:** all selected IDs are loaded via `query($user)`. If even one ID lies outside scope, the whole batch returns `404` and modifies nothing.
4. **`TableWidget`, global search (`⌘K`), and CSV export:** all read through `Resource::query($user)`. (Inside `StatsWidget` and `ChartWidget` closures, call `OrderResource::query($ctx->user)` as well.)
5. **Relationship titles and `_options`:** `belongs_to` column/entry titles, relationship filters, and `Select` / `MultiSelect` options read through the **target resource's** `query($user)` and `Policy::viewAny($user)`.

## Write-time relationship guards and post-write rollback {#write-guards}

- **Relationship target validation (`422`):** on `POST` and `PATCH`, any foreign key submitted for a `->relationship(...)` field must belong to a record visible in the target resource (`viewAny` + target `query($user)`). Submitting an out-of-scope ID returns a `422` field error even if `Rule::exists` would pass on the raw table.
- **Post-write transaction rollback (`403`):** `createRecord()` and `updateRecord()` execute inside a database transaction. Immediately after saving, Tinoleaf re-checks whether the saved key still satisfies `Resource::query($user)`; if a write moves the record out of scope, the transaction rolls back and returns `403`.

:::cards
- resources/authorization | Resource authorization | Combine `Resource::query($user)` with Laravel Policies.
- widgets/stats-widget | Stats widget | Scope KPI queries with `Resource::query($ctx->user)`.
:::
