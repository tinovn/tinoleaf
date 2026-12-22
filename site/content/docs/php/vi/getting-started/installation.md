---
title: Cài đặt
navTitle: Cài đặt
description: Cài gói Composer tinovn/tinoleaf vào ứng dụng Laravel 13, đăng ký AdminPanelProvider, cấu hình Policy truy cập và mở /admin.
order: 11
---

> [!NOTE]
> Bắt đầu từ một ứng dụng Laravel 13 (PHP 8.4+), đã cấu hình kết nối cơ sở dữ liệu SQLite, PostgreSQL hoặc MySQL và chạy xong migration của bảng `users`.

## Xem demo trực tuyến hoặc chạy tại máy {#xem-demo}

Cả ba bản Rust, Go và PHP đều phát cùng hợp đồng JSON `schema/v1` và dùng chung một bộ hiển thị React. Bạn có thể mở hai demo trực tuyến dưới đây để trải nghiệm giao diện thật, hoặc chạy bản Shop PHP ngay tại máy bằng `cd php/examples/shop && php artisan serve`.

:::demo

## Yêu cầu hệ thống {#yeu-cau}

| Thành phần | Phiên bản | Ghi chú |
| --- | --- | --- |
| Laravel | `^13.0` | Có sẵn `App\Models\User`, session guard và `Gate`; Tinoleaf cung cấp màn hình đăng nhập riêng cho từng panel |
| PHP | `^8.4` | Cần các extension `fileinfo`, `intl`, `mbstring` và `pdo` (cùng driver `pdo_sqlite`, `pdo_pgsql` hoặc `pdo_mysql`) |
| Cơ sở dữ liệu | SQLite, PostgreSQL, MySQL / MariaDB | Tìm tiếng Việt không dấu tự động trên cả ba hệ (`SqliteFold` tự đăng ký trên SQLite; PostgreSQL dùng `translate()`; MySQL dùng `replace()`) |
| Trình duyệt | ES2022 | Chrome, Edge, Firefox và Safari phiên bản hiện tại |

## Cài đặt gói Composer {#them-tinoleaf}

Kho mã nguồn `https://github.com/tinovn/tinoleaf` mở công khai theo giấy phép MIT. Nếu Composer báo không tìm thấy gói (gói đang chờ lên Packagist), chạy trước:

```sh
composer config repositories.tinoleaf vcs https://github.com/tinovn/tinoleaf
```

Sau đó cài đặt gói bằng Composer:

```sh
composer require tinovn/tinoleaf
```

Gói duy nhất `tinovn/tinoleaf` đã bao gồm toàn bộ builder PHP (`Tinoleaf\`), HTTP controller và middleware bảo mật, bộ tìm kiếm `Tinoleaf\Search\`, lệnh Artisan sinh mã, mã QR cho 2FA (`bacon/bacon-qr-code`) và bộ hiển thị React dựng sẵn (`php/dist/`).

Laravel tự khám phá `Tinoleaf\TinoleafServiceProvider` qua mục `extra.laravel.providers` trong `composer.json`. Service provider này tự lắng nghe kết nối SQLite qua `SqliteFold::listen(...)` và đăng ký route tài nguyên tĩnh `/vendor/tinoleaf/{file}`.

## Khởi tạo khung panel {#cai-panel}

Chạy `php artisan tinoleaf:install` để tạo `PanelProvider`, Policy truy cập panel và tệp kiểm thử khởi đầu:

```sh
php artisan tinoleaf:install
```

Lệnh không bao giờ ghi đè tệp đã có và tạo sẵn:

- `app/Providers/AdminPanelProvider.php`
- `app/Policies/AdminPanelPolicy.php`
- `tests/Feature/AdminPanelTest.php`

Đăng ký `AdminPanelProvider::class` trong `bootstrap/providers.php` theo hướng dẫn lệnh in ra:

{{php-snippet:provider-registration}}

Dùng `--path=/duong-dan` để đổi tiền tố URL hoặc `--lang=en` để sinh chú thích tiếng Anh.

```php file="app/Providers/AdminPanelProvider.php" check="PanelProvider,Panel,Locale,Profile"
<?php

declare(strict_types=1);

namespace App\Providers;

use App\Policies\AdminPanelPolicy;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Profile;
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
            ->profile(Profile::make()->twoFactor('Shop')->sessions())
            ->access([AdminPanelPolicy::class, 'viewPanel'])
            ->loginGuard([AdminPanelPolicy::class, 'loginGuard']);
    }
}
```

## Chọn ai được vào panel {#chon-ai-duoc-vao}

Panel kiểm tra `access(...)` và `loginGuard(...)` cả lúc đăng nhập (`POST /admin/_login`, `_login/2fa`) lẫn trên **mọi** request tiếp theo thông qua middleware `PanelAccess`. Trong `php/examples/shop`, quản trị viên đã xác minh email và không bị khoá được phép vào:

{{php-snippet:admin-policy}}

> [!WARNING]
> Nếu bảng `users` chưa có cột `is_admin`, `tinoleaf:install` sinh `viewPanel()` trả `false` cho tất cả. Chưa sửa `app/Policies/AdminPanelPolicy.php` thì chưa ai đăng nhập được vào `/admin`.

## Tạo người dùng quản trị và chạy ứng dụng {#tao-nguoi-dung-va-dang-nhap}

```sh
php artisan make:tinoleaf-user
php artisan serve
```

Lệnh `make:tinoleaf-user` hỏi tên, email và mật khẩu tối thiểu 12 ký tự (lưu hash bằng `Hash::make()`). Mở `/admin` trên trình duyệt để đăng nhập.

## Bảng migration tuỳ chọn {#bang-migration-tuy-chon}

Gói `tinovn/tinoleaf` tự đăng ký sẵn các migration cho bảng `tinoleaf_two_factor`, `tinoleaf_notifications`, `tinoleaf_table_preferences` (dùng khi bật `$panel->tablePreferences()`) và `tinoleaf_saved_views` (dùng khi bật `$panel->savedViews(..)`) thông qua `TinoleafMigrations`; chỉ cần chạy `php artisan migrate`.

## Đặc điểm thiết kế theo phong cách Laravel PHP {#dac-diem-ban-php}

- **Policy Laravel mặc định từ chối:** mọi resource dùng lớp Policy chuẩn của Laravel (`<Model>Policy` hoặc khai báo tường minh `protected static ?string $policy = ...;`). Thiếu lớp Policy hoặc thiếu một trong 5 phương thức `viewAny`, `view`, `create`, `update`, `delete` sẽ dừng ứng dụng ngay trong `Panel::check()`.
- **Tên cột dạng chuỗi kiểm tra hai tầng:** các builder nhận tên cột dạng chuỗi (`TextColumn::make('name')`, `MoneyInput::make('price')`); sai cấu hình, sai quan hệ hoặc sai ràng buộc bị `Panel::check()` bắt lúc `boot()` (không chạm CSDL), còn sai tên cột so với bảng thật bị `php artisan tinoleaf:check` bắt.
- **Dùng nguyên cơ chế sẵn có của Laravel 13:** Eloquent `Builder`, `Validator`, `RateLimiter`, `Storage`, cookie `XSRF-TOKEN` mã hoá chuẩn Laravel và phiên đăng nhập chuẩn web guard.

:::cards
- getting-started/quickstart | Bắt đầu nhanh | Sinh và tuỳ chỉnh `ProductResource` đầu tiên bằng PHP.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cấu hình SQLite, PostgreSQL, MySQL và tìm kiếm tiếng Việt không dấu.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem đầy đủ quy tắc `Panel::check()` và `php artisan tinoleaf:check`.
:::
