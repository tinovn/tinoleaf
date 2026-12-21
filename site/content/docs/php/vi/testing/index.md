---
title: Kiểm thử
navTitle: Tổng quan
sectionTitle: Kiểm thử
description: Viết bài kiểm thử PHPUnit cho toàn bộ endpoint, Laravel Policy, phạm vi dòng Resource::query(), lỗi 422 và hợp đồng schema v1.
order: 100
---

Do Tinoleaf đăng ký route Laravel chuẩn dưới `{path}`, bạn kiểm thử toàn bộ khu quản trị trực tiếp bằng PHPUnit feature test (`$this->actingAs($user)->getJson(...)`, `postJson(...)`, `patchJson(...)`, `deleteJson(...)`) mà không cần mở trình duyệt cho từng bài test CRUD hay phân quyền.

## Bài test khởi đầu từ `php artisan tinoleaf:install` {#test-khoi-dau}

`tinoleaf:install` sinh sẵn `tests/Feature/Tinoleaf/AdminPanelTest.php` xác nhận khách chưa đăng nhập gọi `/admin/_me` nhận `401` và `Tinoleaf::check()` vượt qua toàn bộ quy tắc cấu hình lúc khởi động.

## Kiểm thử CRUD, tìm kiếm, bộ lọc và kiểm tra dữ liệu {#test-crud}

```php file="tests/Feature/Tinoleaf/ProductsTest.php" check="actingAs,getJson,postJson,patchJson,deleteJson,assertOk,assertUnprocessable,assertForbidden,assertNotFound,assertNoContent,assertJsonPath,assertJsonValidationErrors"
public function test_product_crud_and_authorization(): void
{
    $admin = User::factory()->admin()->create();
    $customer = User::factory()->create(['is_admin' => false]);
    $category = Category::factory()->create(['name' => 'Bánh kem']);

    // Tài khoản thường bị chặn 403 ngay cả khi payload không hợp lệ (403 trước 422)
    $this->actingAs($customer)
        ->postJson('/admin/_records/products', ['name' => ''])
        ->assertForbidden();

    // Tìm kiếm tiếng Việt không dấu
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

## Năm kịch bản nên kiểm cho mọi resource {#nam-kich-ban}

1. **Từ chối khách và người dùng thường:** `GET {path}/_me` và `GET {path}/_rows/{slug}` trả `401` với khách; tài khoản thường trả `403` qua `$this->actingAs($user)` và trả `422` đồng nhất khi gọi `POST {path}/_login`.
2. **Giới hạn phạm vi dòng (`404`):** đọc, sửa, xoá hoặc xoá hàng loạt bản ghi nằm ngoài `Resource::query($user)` luôn trả `404`.
3. **Kiểm quyền trước kiểm dữ liệu (`403` trước `422`):** gửi payload rỗng/sai luật bằng tài khoản bị từ chối `Policy::create` hoặc `Policy::update` phải nhận `403`, không bao giờ nhận `422`.
4. **Sửa một phần bằng `PATCH`:** chỉ gửi một vài trường lên `PATCH` phải giữ nguyên dữ liệu cũ của các cột không gửi lên.
5. **Header bảo mật:** mọi phản hồi (kể cả `401`, `403`, `404`, `422`) đều có `Content-Security-Policy` kèm `frame-ancestors 'none'` và `X-Frame-Options: DENY`.

## Chạy PHPUnit và `tinoleaf:check` {#chay-test}

```sh
php artisan tinoleaf:check
php artisan test
```

:::cards
- reference/http-contract | Schema v1 và hợp đồng HTTP | Tra cứu mẫu URI, thân JSON và mã trạng thái để viết kiểm thử.
- getting-started/shop-example | Ứng dụng mẫu Shop | Tham khảo bộ kiểm thử đầy đủ trong `php/tests/` và `php/examples/shop`.
:::
