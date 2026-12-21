---
title: Quickstart
navTitle: Quickstart
description: Build a complete ProductResource in Laravel PHP with accent-insensitive search, filters, sectioned forms, Laravel Policy authorization, and PHPUnit tests.
order: 12
---

This guide builds `ProductResource` following `php/examples/shop`: generate code from `App\Models\Product`, register it in `AdminPanelProvider`, open permissions in `ProductPolicy`, shape the list table, and write a PHPUnit feature test.

## 1. Generate a resource from an Eloquent model {#generate}

Run `make:tinoleaf-resource` with `--generate` to inspect the schema of `App\Models\Product` and scaffold the resource and its Policy:

```sh
php artisan make:tinoleaf-resource Product --generate
```

The command creates `app/Tinoleaf/Admin/Resources/ProductResource.php` and `app/Policies/ProductPolicy.php`, then prints the `->resource(ProductResource::class)` line to add to `AdminPanelProvider`. Internal and sensitive columns (`id`, `password`, `remember_token`, `two_factor_secret`, timestamps, and `$hidden` attributes) are skipped automatically.

## 2. Register the resource on your panel {#register}

Register `ProductResource::class` (along with `CategoryResource::class` because `category_id` references `App\Models\Category`) inside `AdminPanelProvider`:

{{php-snippet:panel}}

## 3. Open permissions in the Policy {#allow}

Generated Policy methods return `false` by default so new resources stay closed until reviewed. Edit `app/Policies/ProductPolicy.php` to allow administrators:

{{php-snippet:product-policy}}

## 4. Shape the list table {#shape}

In `ProductResource::table(Table $table)`, add searchable and sortable columns, a monospace SKU, a `relationship(Category::class, 'name')` column, two filters, default sorting, and row/bulk actions:

{{php-snippet:product-table}}

:::preview table

## 5. Write a feature test {#test}

Panel endpoints are standard HTTP routes under `/admin`. Use `$this->actingAs($admin)` in PHPUnit to verify accent-insensitive search, category filtering, `422` duplicate SKU rejection, partial `PATCH` updates, and deletion:

```php file="tests/Feature/AdminCrudTest.php" check="Json,Rows,Saved"
public function test_admin_can_search_create_update_and_delete_products(): void
{
    $admin = User::factory()->create(['is_admin' => true]);
    $category = Category::factory()->create(['name' => 'Bánh mì']);
    $product = Product::factory()->create([
        'category_id' => $category->id,
        'name' => 'Bánh mì bơ tỏi',
        'sku' => 'BM-001',
        'price' => 35_000,
    ]);

    $rows = $this->actingAs($admin)
        ->getJson('/admin/_rows/products?q=banh+mi&filter[category_id]='.$category->id)
        ->assertOk();
    Json::decode(Rows::class, (string) $rows->getContent());
    $rows->assertJsonPath('data.0.sku', 'BM-001');

    $this->actingAs($admin)
        ->postJson('/admin/_records/products', [
            'name' => 'Bánh mì mới',
            'sku' => 'BM-001',
            'category_id' => $category->id,
            'price' => 40_000,
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['sku']);

    $updated = $this->actingAs($admin)
        ->patchJson("/admin/_records/products/{$product->id}", ['price' => 42_000])
        ->assertOk();
    Json::decode(Saved::class, (string) $updated->getContent());
    $updated->assertJsonPath('key', (string) $product->id);

    $this->actingAs($admin)
        ->deleteJson("/admin/_records/products/{$product->id}")
        ->assertNoContent();
}
```

:::cards
- resources | Resources | Inspect every method on `Tinoleaf\Resource`, `rules()`, and `query()`.
- tables | Tables | Configure columns, accent-insensitive search, filter chips, and pagination.
- forms | Forms | Build multi-column sections, tabs, VND money inputs, and Laravel Validator rules.
- testing | Testing | Verify `401` guests, `403` non-admins, `404` out-of-scope records, and JSON Schema compliance.
:::
