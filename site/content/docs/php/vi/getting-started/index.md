---
title: Bắt đầu
navTitle: Tổng quan
sectionTitle: Bắt đầu
description: Đi từ một ứng dụng Laravel 13 mới tạo đến khu quản trị hoàn chỉnh có phân quyền Policy, resource Eloquent, bảng, form và kiểm thử PHPUnit.
order: 10
---

Tinoleaf cài đặt dưới dạng gói Composer chuẩn (`tinovn/tinoleaf`) bên trong ứng dụng Laravel 13 (PHP 8.4+). Ứng dụng của bạn giữ toàn quyền quản lý kết nối CSDL, Eloquent model, migration, guard phiên đăng nhập và lớp Policy; `TinoleafServiceProvider` được Laravel tự động khám phá, phục vụ route của các panel, lệnh Artisan sinh mã và bộ hiển thị React dựng sẵn tại `/vendor/tinoleaf/`.

:::demo

## Chuẩn bị trước khi cài {#chuan-bi}

| Công cụ hoặc gói | Phiên bản | Vai trò |
| --- | --- | --- |
| Laravel (`laravel/framework`) | `^13.0` | Eloquent ORM, xác thực phiên, `Gate`/Policy, bảo vệ CSRF, `Validator` và `RateLimiter` |
| PHP | `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | Chạy `declare(strict_types=1)`, kiểm magic-byte tải tệp, chuẩn hoá Unicode và UDF SQLite |
| Cơ sở dữ liệu | SQLite, PostgreSQL hoặc MySQL / MariaDB | Cả ba đều hỗ trợ tìm tiếng Việt không dấu (`SqliteFold` tự đăng ký `tinoleaf_fold()` cho SQLite) |
| Cache store | `database` hoặc `redis` | Lưu bộ đếm giới hạn đăng nhập và 2FA khi chạy nhiều worker PHP-FPM (`null` bị chặn lúc khởi động) |

## Lộ trình thiết lập {#lo-trinh-thiet-lap}

1. **Cài gói và dựng khung `/admin`:** chạy `composer require tinovn/tinoleaf`, sau đó chạy `php artisan tinoleaf:install` và đăng ký `AdminPanelProvider` trong `bootstrap/providers.php`.
2. **Sinh resource đầu tiên:** chạy `php artisan make:tinoleaf-resource Product --generate` để đọc bảng của `App\Models\Product` và tạo `ProductResource` cùng `ProductPolicy`.
3. **Mở quyền tường minh:** sửa 5 phương thức cơ bản (`viewAny`, `view`, `create`, `update`, `delete`) trong `app/Policies/ProductPolicy.php` (mặc định trả `false`).
4. **Kiểm chứng bằng PHPUnit:** gọi `/admin/_rows/products` và `/admin/_records/products` qua `$this->actingAs($admin)->getJson(...)` và `postJson(...)`.

:::cards
- getting-started/installation | Cài đặt | Cài gói Composer, đăng ký `AdminPanelProvider` và mở `/admin`.
- getting-started/quickstart | Bắt đầu nhanh | Sinh, tuỳ chỉnh, mở quyền và viết kiểm thử cho `ProductResource`.
- getting-started/shop-example | Ứng dụng mẫu Shop | Khám phá ứng dụng tiệm bánh hai panel tại `php/examples/shop`.
:::
