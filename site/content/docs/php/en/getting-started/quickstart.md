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

```php file="app/Providers/AdminPanelProvider.php" check="PanelProvider,Panel,Locale"
<?php

declare(strict_types=1);

namespace App\Providers;

use App\Policies\AdminPanelPolicy;
use App\Tinoleaf\Admin\Resources\CategoryResource;
use App\Tinoleaf\Admin\Resources\CustomerResource;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use App\Tinoleaf\Admin\Widgets\DashboardWidgets;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Schema\Locale;

final class AdminPanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->id('admin')
            ->path('/admin')
            ->brand('Shop')
            ->locale(Locale::Vi)
            ->access([AdminPanelPolicy::class, 'viewPanel'])
            ->loginGuard([AdminPanelPolicy::class, 'loginGuard'])
            ->navigationGroup('Sales')
            ->resource(OrderResource::class)
            ->resource(CustomerResource::class)
            ->navigationGroup('Catalog')
            ->resource(ProductResource::class)
            ->resource(CategoryResource::class)
            ->widgets([
                DashboardWidgets::numbers(),
                DashboardWidgets::latestOrders(),
            ]);
    }
}
```

## 3. Open permissions in the Policy {#allow}

Generated Policy methods return `false` by default so new resources stay closed until reviewed. Edit `app/Policies/ProductPolicy.php` to allow administrators:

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
    public function restore(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function forceDelete(User $user, Product $product): bool { return (bool) $user->is_admin; }
}
```

## 4. Shape the list table {#shape}

In `ProductResource::table(Table $table)`, add searchable and sortable columns, a monospace SKU, a `relationship(Category::class, 'name')` column, two filters, default sorting, and row/bulk actions:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Table,TextColumn,MoneyColumn,NumberColumn,ToggleColumn,SelectFilter,TernaryFilter,Breakpoint,SortDirection"
public static function table(Table $table): Table
{
    return $table
        ->column(TextColumn::make('name')->label('Product')->searchable()->sortable())
        ->column(
            TextColumn::make('sku')
                ->label('SKU')
                ->mono()
                ->searchable()
                ->sortable()
                ->hideBelow(Breakpoint::Md),
        )
        ->column(
            TextColumn::make('category_id')
                ->label('Category')
                ->relationship(Category::class, 'name')
                ->hideBelow(Breakpoint::Md),
        )
        ->column(MoneyColumn::make('price')->label('Price')->sortable())
        ->column(NumberColumn::make('stock')->label('Stock')->suffix('pcs')->sortable())
        ->column(ToggleColumn::make('is_visible')->label('Visible'))
        ->filter(SelectFilter::make('category_id')->label('Category')->relationship(Category::class, 'name'))
        ->filter(TernaryFilter::make('is_visible')->label('Storefront')->trueLabel('Visible')->falseLabel('Hidden'))
        ->defaultSort('name', SortDirection::Asc)
        ->editAction()
        ->deleteAction()
        ->bulkDeleteAction();
}
```

:::preview table

## 5. Write a feature test {#test}

Panel endpoints are standard HTTP routes under `/admin`. Use `$this->actingAs($admin)` in PHPUnit to verify accent-insensitive search, category filtering, `422` duplicate SKU rejection, partial `PATCH` updates, and deletion:

```php file="tests/Feature/AdminProductsTest.php" check="actingAs,getJson,postJson,patchJson,deleteJson,assertOk,assertUnprocessable,assertJsonPath,assertJsonValidationErrors,assertNoContent"
public function test_admin_can_search_create_update_and_delete_products(): void
{
    $admin = User::factory()->admin()->create();
    $category = Category::factory()->create(['name' => 'Bánh mì']);
    $product = Product::factory()->create([
        'category_id' => $category->id,
        'name' => 'Bánh mì bơ tỏi',
        'sku' => 'BM-001',
        'price' => 35_000,
    ]);

    $this->actingAs($admin)
        ->getJson('/admin/_rows/products?q=banh+mi&filter[category_id]=' . $category->id)
        ->assertOk()
        ->assertJsonPath('rows.0.cells.sku', 'BM-001');

    $this->actingAs($admin)
        ->postJson('/admin/_records/products', [
            'name' => 'Bánh mì mới',
            'sku' => 'BM-001',
            'category_id' => $category->id,
            'price' => 40_000,
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['sku']);

    $this->actingAs($admin)
        ->patchJson("/admin/_records/products/{$product->id}", ['price' => 42_000])
        ->assertOk()
        ->assertJsonPath('values.price', 42_000);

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
