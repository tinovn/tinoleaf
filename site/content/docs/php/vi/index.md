---
title: Giới thiệu
navTitle: Giới thiệu
description: Khu quản trị cho Laravel PHP (Laravel 13, PHP 8.4+), dùng chung lược đồ JSON v1 và bộ hiển thị React nhúng sẵn của Tinoleaf.
order: 1
---

Tinoleaf cho Laravel PHP (`tinovn/tinoleaf`) giúp bạn khai báo resource, bảng dữ liệu, biểu mẫu, trang xem chi tiết, chính sách phân quyền và widget thống kê bằng mã PHP có kiểu chặt (`declare(strict_types=1)`). Máy chủ Laravel 13 phát cùng JSON `schema/v1` và hợp đồng HTTP như bản Rust và bản Go, đồng thời phục vụ cùng gói giao diện React Tino Design System v2 dựng sẵn tại `/vendor/tinoleaf/` mà không cần chạy Vite hay Node.js trên máy chủ production.

:::demo

## Vì sao chọn Tinoleaf bản PHP {#vi-sao-chon-tinoleaf-php}

- **Ưu tiên tiếng Việt, có sẵn tiếng Anh:** panel mặc định dùng `Locale::Vi` và múi giờ `Asia/Ho_Chi_Minh`, tích hợp sẵn `Locale::En`.
- **Tiền VND dạng số nguyên:** `MoneyColumn` và `MoneyInput` mặc định `VND`, trao đổi số nguyên theo đơn vị tiền tệ nhỏ nhất, không sai số dấu phẩy động.
- **Tìm kiếm tiếng Việt không dấu:** tự động chạy trên SQLite (`SqliteFold` đăng ký hàm `tinoleaf_fold()` ngay khi `TinoleafServiceProvider` khởi động), PostgreSQL (`translate()`) và MySQL / MariaDB (`replace()`) cho cả NFC lẫn NFD, luôn thoát ký tự đại diện của `LIKE`.
- **Kiểm tra cấu hình sớm và `tinoleaf:check`:** mọi builder khởi tạo qua `::make(...)` với chuỗi fluent `camelCase`; `Panel::check()` rà soát policy, slug, quan hệ, tải tệp và widget lúc `boot()`, còn `php artisan tinoleaf:check` kiểm chứng thêm tên cột đối chiếu với lược đồ CSDL thật.
- **Mặc định từ chối qua Laravel Policy:** thiếu lớp Policy hoặc thiếu method tương ứng luôn bị từ chối (`false`); `tinoleaf:install` và `make:tinoleaf-resource` không ghi đè tệp cũ, bỏ qua trường nhạy cảm và sinh Policy trả `false` cho tới khi bạn chủ động mở quyền.
- **Đóng gói sẵn giao diện React:** `TinoleafServiceProvider` phục vụ trực tiếp gói `php/dist/` qua `AssetController` tại `/vendor/tinoleaf/{file}`, không cần biên dịch frontend khi triển khai.

## Ma trận hỗ trợ bản 0.2.13 {#ma-tran-ho-tro}

| Thành phần | Hỗ trợ ở 0.2.13 | Mức kiểm chứng |
| --- | --- | --- |
| Laravel | `^13.0` (`laravel/framework`) | Kiểm thử qua Orchestra Testbench 11 & `php/examples/shop` |
| PHP | `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | PHPUnit 13 + Larastan / PHPStan |
| SQLite | Hỗ trợ đầy đủ kèm tìm tiếng Việt không dấu (`SqliteFold`) | Chạy trên mọi lượt CI (`php/tests/` và `php/examples/shop`) |
| PostgreSQL | Hỗ trợ đầy đủ kèm tìm tiếng Việt không dấu (`translate`) | Kiểm thử với PostgreSQL 16/18 |
| MySQL | Hỗ trợ (MySQL / MariaDB) kèm tìm tiếng Việt không dấu | Kiểm thử với MySQL 8.4 |
| Ngôn ngữ giao diện | Tiếng Việt (`Locale::Vi`), Tiếng Anh (`Locale::En`) | Kiểm thử đầu-cuối cả hai ngôn ngữ |
| Trình duyệt | Trình duyệt hiện đại hỗ trợ ES2022 modules | Dùng chung bộ hiển thị React và hợp đồng `schema/v1` với bản Rust và Go |

## Bốn bước dựng panel {#bon-buoc-dung-panel}

1. Cài đặt gói Composer công khai bằng lệnh `composer require tinovn/tinoleaf`.
2. Chạy `php artisan tinoleaf:install` để tạo `AdminPanelProvider`, `AdminPanelPolicy` và tệp kiểm thử khởi đầu, rồi đăng ký provider trong `bootstrap/providers.php`.
3. Sinh resource từ Eloquent model bằng `php artisan make:tinoleaf-resource Product --generate` và mở quyền trong `app/Policies/ProductPolicy.php`.
4. Tạo tài khoản quản trị bằng `php artisan make:tinoleaf-user`, chạy `php artisan serve` và mở `/admin`.

:::cards
- getting-started/installation | Cài đặt | Thêm gói Composer, đăng ký `AdminPanelProvider` và khởi tạo `/admin`.
- getting-started/quickstart | Bắt đầu nhanh | Dựng, cấp quyền và kiểm thử hoàn chỉnh resource Sản phẩm bằng Laravel PHP.
- resources | Resource | Hiểu cách lớp `Tinoleaf\Resource` biến Eloquent model thành trang danh sách, tạo, sửa và xem.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cách `Tinoleaf\Search` và `SqliteFold` xử lý tìm kiếm tiếng Việt không dấu trên cả ba hệ CSDL.
:::
