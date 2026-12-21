---
title: Ứng dụng mẫu Shop
navTitle: Ứng dụng mẫu Shop
description: Khám phá php/examples/shop — ứng dụng tiệm bánh hai panel trên Laravel 13 dùng chung lược đồ schema v1 và dữ liệu mẫu với bản Rust và Go.
order: 13
---

`php/examples/shop` là ứng dụng quản lý tiệm bánh hoàn chỉnh trên Laravel 13 và SQLite, chạy song hành hai panel (`/admin` cho quản trị cửa hàng và `/warehouse` cho bếp & kho). Shop PHP phát cùng JSON `schema/v1` và dữ liệu mẫu cố định như `examples/shop` (Rust) và `go/examples/shop` (Go).

> [!NOTE]
> Demo công khai trên mạng chỉ chạy hai bản `/rust/admin` và `/go/admin`. Để chạy thử bản PHP trực tiếp trên máy của bạn, khởi động `php/examples/shop` qua `php artisan serve` như hướng dẫn bên dưới.

## Sáu resource ở `/admin` và cấu trúc menu {#sau-resource}

`AdminPanelProvider` chia sáu resource vào hai nhóm menu và một nhóm menu con **Cài đặt** (`cluster('cai-dat', 'Cài đặt', Icon::Gear)`), kèm bốn widget trên bảng điều khiển:

| Nhóm / Cluster | Lớp Resource | Slug | Điểm nổi bật |
| --- | --- | --- | --- |
| `Bán hàng` | `OrderResource` | `orders` | `BadgeColumn` 5 trạng thái đơn, `SelectFilter` dạng chip, action tuỳ chỉnh xác nhận/huỷ đơn, `HasManyRelation` mục hàng và `navigationBadge` đếm đơn mới |
| `Bán hàng` | `CustomerResource` | `customers` | `TextColumn` kèm dòng phụ `description('email')`, nhãn hạng khách (`vip`, `new`, `regular`), `Radio` dạng thẻ và `HasManyRelation` đơn hàng |
| `Hàng hoá` | `ProductResource` | `products` | `MoneyColumn` và `MoneyInput` tiền VND, form 2 tab, `Repeater` 2 tầng có khoá phần tử, `FileUpload` ảnh, `BelongsToManyRelation` nhãn, xuất/nhập CSV và xoá mềm |
| `Hàng hoá` | `TagResource` | `tags` | Danh sách nhãn sản phẩm với `BelongsToManyRelation` hai chiều |
| Cluster `Cài đặt` → `Hàng hoá` | `CategoryResource` | `categories` | Kéo thả đổi thứ tự (`reorderable('sort_order')`), luật slug chữ thường ASCII và chặn xoá khi còn sản phẩm (`409`) |
| Cluster `Cài đặt` → `Cửa hàng` | `StaffResource` | `staff` | Quản lý tài khoản nhân viên, vai trò và khoá phiên tức thì qua `loginGuard` |

Panel thứ hai `WarehousePanelProvider` gắn tại `/warehouse` với màu thương hiệu và màu khung riêng, chứa hai resource `StockResource` và `PreparingOrderResource`.

## Dữ liệu mẫu cố định và chạy tại máy {#du-lieu-mau}

`php/examples/shop/database/seeders/` tạo cùng bộ dữ liệu tiếng Việt cố định như bản Shop Rust và Go (`6` danh mục, `60` sản phẩm, `150` khách hàng với email `@example.vn`, `300` đơn hàng và tài khoản quản trị/kho/khách):

```sh
cd php/examples/shop
composer install
php artisan migrate:fresh --seed
php artisan serve
```

Mở `http://127.0.0.1:8000/admin` (hoặc `/warehouse`) trên trình duyệt để trải nghiệm đầy đủ cả hai panel bản PHP.

## Số liệu và biểu đồ trên bảng điều khiển {#so-lieu-tong-quan}

`App\Tinoleaf\Admin\Widgets\DashboardWidgets` khai báo bốn widget:

1. `numbers()` (`StatsWidget`) tính doanh thu tháng, đơn hàng và khách mới so với cùng kỳ tháng trước theo múi giờ `Asia/Ho_Chi_Minh`, cùng số sản phẩm sắp hết hàng.
2. `revenueChart()` (`ChartWidget`) vẽ biểu đồ doanh thu theo khoảng thời gian (`7d`, `30d`, `12m`).
3. `latestOrders()` và `pendingOrders()` (`TableWidget`) hiển thị đơn mới nhất và đơn chờ xử lý trong phạm vi `OrderResource::query($user)`.

## Chạy bộ kiểm thử PHPUnit {#chay-kiem-thu}

```sh
vendor/bin/phpunit -c php/phpunit.xml
```

Bộ kiểm thử chạy unit test của gói `php/tests/` (đối chiếu từng JSON với `schema/v1/tinoleaf.schema.json` qua `opis/json-schema`) và feature test của `php/examples/shop`.

:::cards
- widgets | Bảng điều khiển và widget | Cách `StatsWidget`, `ChartWidget` và `TableWidget` tính số liệu theo quyền người dùng.
- testing | Kiểm thử | Cách viết feature test kiểm tra phân quyền, phạm vi dòng và lược đồ JSON bằng PHPUnit.
:::
