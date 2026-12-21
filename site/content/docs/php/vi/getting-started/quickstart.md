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

{{php-snippet:panel}}

## 3. Mở quyền trong Policy {#allow}

Mọi phương thức Policy sinh ra mặc định trả `false` để trang mới luôn đóng cho tới khi bạn duyệt lại. Sửa `app/Policies/ProductPolicy.php` để cấp quyền cho quản trị viên:

{{php-snippet:product-policy}}

## 4. Tinh chỉnh bảng danh sách {#shape}

Trong `ProductResource::table(Table $table)`, đặt nhãn tiếng Việt, chữ đơn cách cho SKU, cột quan hệ `relationship(Category::class, 'name')`, hai bộ lọc, sắp xếp mặc định và thao tác sửa/xoá:

{{php-snippet:product-table}}

:::preview table

## 5. Viết kiểm thử tích hợp {#test}

Các endpoint của panel là route HTTP chuẩn dưới `/admin`. Dùng `$this->actingAs($admin)` trong PHPUnit để kiểm tra tìm kiếm không dấu, lọc theo danh mục, lỗi `422` khi trùng SKU, sửa một phần bằng `PATCH` và xoá bản ghi:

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
- resources | Resource | Xem chi tiết từng phương thức của `Tinoleaf\Resource`, `rules()` và `query()`.
- tables | Bảng | Cấu hình cột, tìm kiếm không dấu, chip lọc và phân trang.
- forms | Form | Chia khối hai cột, tab, ô nhập tiền VND và luật kiểm tra Laravel Validator.
- testing | Kiểm thử | Kiểm thử khách `401`, người dùng thường `403`, phạm vi dòng `404` và JSON Schema.
:::
