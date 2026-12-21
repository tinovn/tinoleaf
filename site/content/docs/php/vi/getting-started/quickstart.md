---
title: Bắt đầu nhanh
navTitle: Bắt đầu nhanh
description: Dựng hoàn chỉnh ProductResource bằng Laravel PHP với tìm kiếm không dấu, bộ lọc, form chia khối, Laravel Policy và bài kiểm thử PHPUnit.
order: 12
---

Hướng dẫn này dựng `ProductResource` theo cấu trúc của `php/examples/shop`: sinh mã từ `App\Models\Product`, đăng ký vào `AdminPanelProvider`, mở quyền trong `ProductPolicy`, tinh chỉnh bảng danh sách và viết feature test bằng PHPUnit.

## 1. Sinh resource từ Eloquent model {#generate}

Chạy `make:tinoleaf-resource` kèm `--generate` để đọc lược đồ cột của `App\Models\Product` và tạo sẵn lớp resource cùng Policy:

```sh
php artisan make:tinoleaf-resource Product --generate
```

Lệnh tạo `app/Tinoleaf/Admin/Resources/ProductResource.php` và `app/Policies/ProductPolicy.php`, sau đó in dòng `->resource(ProductResource::class)` để gắn vào `AdminPanelProvider`. Các cột nội bộ hoặc nhạy cảm (`id`, `password`, `remember_token`, `two_factor_secret`, mốc thời gian và cột trong `$hidden`) tự động được bỏ qua.

## 2. Đăng ký resource vào panel {#register}

Đăng ký `ProductResource::class` (cùng `CategoryResource::class` vì `category_id` trỏ tới `App\Models\Category`) trong `AdminPanelProvider`:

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
            ->navigationGroup('Bán hàng')
            ->resource(OrderResource::class)
            ->resource(CustomerResource::class)
            ->navigationGroup('Hàng hoá')
            ->resource(ProductResource::class)
            ->resource(CategoryResource::class)
            ->widgets([
                DashboardWidgets::numbers(),
                DashboardWidgets::latestOrders(),
            ]);
    }
}
```

## 3. Mở quyền trong Policy {#allow}

Mọi phương thức Policy sinh ra mặc định trả `false` để trang mới luôn đóng cho tới khi bạn duyệt lại. Sửa `app/Policies/ProductPolicy.php` để cấp quyền cho quản trị viên:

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

## 4. Tinh chỉnh bảng danh sách {#shape}

Trong `ProductResource::table(Table $table)`, đặt nhãn tiếng Việt, chữ đơn cách cho SKU, cột quan hệ `relationship(Category::class, 'name')`, hai bộ lọc, sắp xếp mặc định và thao tác sửa/xoá:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Table,TextColumn,MoneyColumn,NumberColumn,ToggleColumn,SelectFilter,TernaryFilter,Breakpoint,SortDirection"
public static function table(Table $table): Table
{
    return $table
        ->column(TextColumn::make('name')->label('Sản phẩm')->searchable()->sortable())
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
                ->label('Danh mục')
                ->relationship(Category::class, 'name')
                ->hideBelow(Breakpoint::Md),
        )
        ->column(MoneyColumn::make('price')->label('Giá')->sortable())
        ->column(NumberColumn::make('stock')->label('Tồn kho')->suffix('cái')->sortable())
        ->column(ToggleColumn::make('is_visible')->label('Hiện'))
        ->filter(SelectFilter::make('category_id')->label('Danh mục')->relationship(Category::class, 'name'))
        ->filter(TernaryFilter::make('is_visible')->label('Trên cửa hàng')->trueLabel('Đang hiện')->falseLabel('Đang ẩn'))
        ->defaultSort('name', SortDirection::Asc)
        ->editAction()
        ->deleteAction()
        ->bulkDeleteAction();
}
```

:::preview table

## 5. Viết kiểm thử tích hợp {#test}

Các endpoint của panel là route HTTP chuẩn dưới `/admin`. Dùng `$this->actingAs($admin)` trong PHPUnit để kiểm tra tìm kiếm không dấu, lọc theo danh mục, lỗi `422` khi trùng SKU, sửa một phần bằng `PATCH` và xoá bản ghi:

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
- resources | Resource | Xem chi tiết từng phương thức của `Tinoleaf\Resource`, `rules()` và `query()`.
- tables | Bảng | Cấu hình cột, tìm kiếm không dấu, chip lọc và phân trang.
- forms | Form | Chia khối hai cột, tab, ô nhập tiền VND và luật kiểm tra Laravel Validator.
- testing | Kiểm thử | Kiểm thử khách `401`, người dùng thường `403`, phạm vi dòng `404` và JSON Schema.
:::
