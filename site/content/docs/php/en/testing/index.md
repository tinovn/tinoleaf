---
title: Testing
navTitle: Overview
sectionTitle: Testing
description: Write PHPUnit feature tests covering every endpoint, Laravel Policy, Resource::query() row scope, 422 validation errors, and schema v1 compliance.
order: 100
---

Because Tinoleaf mounts standard Laravel routes under `{path}`, you can test your entire admin panel directly with PHPUnit (`$this->actingAs($user)->getJson(...)`, `postJson(...)`, `patchJson(...)`, `deleteJson(...)`) without booting a browser for every CRUD or authorization check.

## Starter test from `php artisan tinoleaf:install` {#starter-test}

`tinoleaf:install` generates `tests/Feature/Tinoleaf/AdminPanelTest.php`, verifying that guests calling `/admin/_me` receive `401` and that `Tinoleaf::check()` passes all boot checks.

## Testing CRUD, search, filters, and validation {#test-crud}

```php file="tests/Feature/Tinoleaf/ProductsTest.php" check="actingAs,getJson,postJson,patchJson,deleteJson,assertOk,assertUnprocessable,assertForbidden,assertNotFound,assertNoContent,assertJsonPath,assertJsonValidationErrors"
public function test_product_crud_and_authorization(): void
{
    $admin = User::factory()->admin()->create();
    $customer = User::factory()->create(['is_admin' => false]);
    $category = Category::factory()->create(['name' => 'Bánh kem']);

    // Non-admin receives 403 even on an invalid payload (403 before 422)
    $this->actingAs($customer)
        ->postJson('/admin/_records/products', ['name' => ''])
        ->assertForbidden();

    // Accent-insensitive Vietnamese search
    Product::factory()->create([
        'category_id' => $category->id,
        'name' => 'Bánh kem dâu',
        'sku' => 'BK-001',
        'price' => 390_000,
    ]);

    $this->actingAs($admin)
        ->getJson('/admin/_rows/products?q=banh+kem+dau')
        ->assertOk()
        ->assertJsonPath('rows.0.cells.sku', 'BK-001');
}
```

## Five checks to write for every resource {#five-checks}

1. **Reject guests and regular users:** `GET {path}/_me` and `GET {path}/_rows/{slug}` return `401` for guests; non-admin accounts receive `403` via `$this->actingAs($user)` and a uniform `422` from `POST {path}/_login`.
2. **Row scoping (`404`):** reading, updating, deleting, or bulk-deleting any record outside `Resource::query($user)` returns `404`.
3. **Authorization before validation (`403` before `422`):** invalid payloads from accounts denied by `Policy::create` or `Policy::update` must receive `403`, never `422`.
4. **Partial `PATCH` updates:** sending a subset of fields preserves untouched columns in the database.
5. **Security headers:** every response (including `401`, `403`, `404`, `422`) includes `Content-Security-Policy` with `frame-ancestors 'none'` and `X-Frame-Options: DENY`.

## Run PHPUnit and `tinoleaf:check` {#run-tests}

```sh
php artisan tinoleaf:check
php artisan test
```

:::cards
- reference/http-contract | Schema v1 and HTTP contract | Endpoints, payloads, and status codes for writing feature tests.
- getting-started/shop-example | Shop example | Full test suite in `php/tests/` and `php/examples/shop`.
:::
