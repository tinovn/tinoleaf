---
title: Resource authorization
navTitle: Resource authorization
description: Enforce deny-by-default Laravel Policies on every Tinoleaf\Resource, run authorization before Validator, and drive per-row _can flags.
order: 34
---

Tinoleaf PHP authorizes every resource through standard **Laravel Policies** using a **deny-by-default** contract. Tinoleaf resolves the Policy from `Resource::$policy` when set, or via `Gate::getPolicyFor(Resource::$model)`. A missing Policy class or any missing method among the five required checks fails `Panel::check()` at `boot()`.

## Five required Policy methods {#five-methods}

```php file="app/Policies/ProductPolicy.php" check="Authenticatable"
<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\Product;
use App\Models\User;

final class ProductPolicy
{
    public function viewAny(User $user): bool { return (bool) $user->is_admin; }
    public function view(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function create(User $user): bool { return (bool) $user->is_admin; }
    public function update(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function delete(User $user, Product $product): bool { return (bool) $user->is_admin; }
}
```

| Policy method | Signature | Protects |
| --- | --- | --- |
| `viewAny` | `viewAny(User $user): bool\|Response` | Sidebar visibility, list `_schema`, `GET _rows/{slug}`, `TableWidget`, relationship column titles, and `_options` |
| `view` | `view(User $user, Model $record): bool\|Response` | Single-record reads: `_schema?page={slug}/{key}`, `GET _infolist/{slug}/{key}`, `GET _records/{slug}/{key}`, and `_files` (checks `viewAny` first) |
| `create` | `create(User $user): bool\|Response` | Create button, `_schema?page={slug}/create`, create `_options`, `POST _records/{slug}`, and CSV import |
| `update` | `update(User $user, Model $record): bool\|Response` | Edit page (`viewAny` + `view` + `update`), row edit button, `_options?record={key}`, `PATCH _records/{slug}/{key}`, and drag reorder |
| `delete` | `delete(User $user, Model $record): bool\|Response` | Row delete button, `DELETE _records/{slug}/{key}`, and per-row checks inside `POST _action/{slug}/bulk_delete` |

Each method may return `bool` or `Illuminate\Auth\Access\Response`, and Tinoleaf respects `before(User $user, string $ability)` defined on that Policy class.

> [!WARNING]
> `Policy::view` blocks opening an individual record by key; it does **not** hide rows from `GET _rows/{slug}`, `TableWidget`, or option lists. To hide records from lists, filter them in `Resource::query($user)`.

## Two optional methods for `SoftDeletes` {#soft-delete-methods}

When the Eloquent model uses `SoftDeletes`, two extra Policy methods govern trash operations. If absent on the Policy class, both default to **`false`**:

| Policy method | Protects |
| --- | --- |
| `restore(User $user, Model $record)` | `restoreAction()` on trashed rows, the **Restore** banner button on view/edit pages, and `POST _action/{slug}/restore` / `bulk_restore` |
| `forceDelete(User $user, Model $record)` | `forceDeleteAction()` on trashed rows and `POST _action/{slug}/force_delete` / `bulk_force_delete` |

## Authorization always runs before `Validator` {#before-validation}

On every write (`POST`, `PATCH`, `DELETE`, custom actions, and CSV import), Tinoleaf checks panel access, loads the record via `Resource::query($user)` (`404` outside scope), and evaluates the Policy **before** running `Validator` on `rules()`. Unauthorized requests always receive `403`, never `422`, preventing data probing via `Rule::unique` or `Rule::exists`.

## `page.can` and per-row `_can` flags {#can-flags}

- List `_schema` emits `page.can.create` from `Policy::create($user)`, while `page.can.update` and `page.can.delete` reflect table action declarations.
- `_rows` computes `_can: { view, update, delete }` (plus `restore`, `force_delete`, `trashed` when `SoftDeletes` is active) per record so the UI hides unauthorized controls while the server re-checks the Policy on every mutation.

:::cards
- resources/soft-deletes | Soft deletes and trash | Using `SoftDeletes` with `restore` and `forceDelete`.
- resources/scoping | Row scoping | Restricting visible and writable rows with `Resource::query($user)`.
- access | Users and access | Combining `Panel::access`, `loginGuard`, and Laravel Policies.
:::
