---
title: Nhiều panel trong một ứng dụng
navTitle: Nhiều panel
description: Đăng ký nhiều PanelProvider trong một ứng dụng Laravel, phân quyền access theo vai trò, bộ chuyển panel trên Topbar, authGuard riêng và cờ --panel.
order: 82
---

Một ứng dụng Laravel có thể đăng ký nhiều lớp con `Tinoleaf\PanelProvider` độc lập trong `bootstrap/providers.php` — dùng chung một guard và model `App\Models\User` (ví dụ `/admin` cho chủ cửa hàng và `/warehouse` cho nhân viên bếp & kho) hoặc tách riêng từng Laravel auth guard (`->authGuard('partner')`).

## Đăng ký nhiều panel {#dang-ky-nhieu-panel}

Liệt kê từng `PanelProvider` trong `bootstrap/providers.php`:

```php file="bootstrap/providers.php" check="PanelProvider"
<?php

return [
    App\Providers\AppServiceProvider::class,
    App\Providers\AdminPanelProvider::class,
    App\Providers\WarehousePanelProvider::class,
];
```

Mỗi panel giữ riêng `id`, `path`, thương hiệu (`brand`, `brandColor`, `chromeColor`, `logo`), điều hướng, danh sách resource, widget và bộ đếm giới hạn tốc độ tách biệt theo `panel.id`.

## Phân quyền `access` và `policy` theo từng panel {#phan-quyen-access}

Mỗi `PanelProvider` khai báo `access(...)` và `loginGuard(...)` riêng. Khi hai panel quản lý cùng một Eloquent model (ví dụ `Product` ở `/admin` và `StockResource` ở `/warehouse`), đặt `protected static ?string $policy = WarehouseStockPolicy::class;` trên resource thứ hai để dùng bộ quyền riêng:

```php file="app/Providers/WarehousePanelProvider.php" check="PanelProvider,Panel"
<?php

declare(strict_types=1);

namespace App\Providers;

use App\Models\User;
use App\Tinoleaf\Warehouse\Resources\OrderQueueResource;
use App\Tinoleaf\Warehouse\Resources\StockResource;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;

final class WarehousePanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->id('warehouse')
            ->path('/warehouse')
            ->brand('Bếp & Kho')
            ->brandColor('#0f766e')
            ->chromeColor('#134e4a')
            ->access(static fn (User $user): bool => (bool) $user->is_admin || $user->role === 'warehouse')
            ->loginGuard(static fn (User $user): bool => $user->email_verified_at !== null && ! $user->is_locked)
            ->resource(StockResource::class)
            ->resource(OrderQueueResource::class);
    }
}
```

- Khi hai panel dùng chung guard (`web`), người dùng đã đăng nhập ở `/admin` sang `/warehouse` vẫn đi qua `access` và `loginGuard` của `/warehouse` trên mọi request.
- Nếu nhân viên kho mở `/admin/_me` hoặc `/admin/_schema`, máy chủ trả `403` mà không làm mất phiên ở `/warehouse`.
- Bấm Đăng xuất ở bất kỳ panel nào sẽ xoá phiên chung của guard đó.

## Bộ chuyển panel trên `Topbar` {#bo-chuyen-panel}

Phản hồi `GET {path}/_schema` chỉ phát trường `panels` (`PanelLink[]`) khi ứng dụng có từ 2 panel dùng chung guard **và** người dùng đang đăng nhập vượt qua cả `access` lẫn `loginGuard` của ít nhất **2 panel** (panel hiện tại có `current: true`):

- **Không lộ panel ngoài quyền:** nhân viên kho chỉ vào được `/warehouse` sẽ không nhận trường `panels` và không biết sự tồn tại của `/admin`.
- **Hiển thị bằng `TopbarPicker`:** khi `panels` có từ 2 mục trở lên, bộ hiển thị gắn `TopbarPicker` vào bên trái thanh trên.
- **Tải lại toàn trang khi chuyển:** chọn panel khác gọi `window.location.assign(path)` để nạp lại `data-boot`, màu thương hiệu, logo và làm sạch bộ đệm React Query của panel đích.

## Lỗi kiểm tra lúc khởi động {#loi-khoi-dong}

Khi ứng dụng `boot()`, `Tinoleaf::check()` kiểm tra toàn bộ tập panel đã đăng ký:

| Lỗi cấu hình | Hành vi khi khởi động |
| --- | --- |
| Trùng `panel.id` | Ném ngoại lệ ngay: mỗi panel phải có mã `id` duy nhất (`admin`, `warehouse`). |
| Trùng `panel.path` | Ném ngoại lệ ngay: không được gắn hai panel lên cùng một đường dẫn. |
| Đường dẫn lồng nhau | Ném ngoại lệ ngay khi một đường dẫn là tiền tố phân đoạn của đường dẫn khác (như `/admin` và `/admin/warehouse`). Đặt ngang hàng như `/admin` và `/warehouse` (`/admin` và `/administration` vẫn hợp lệ). |
| Đường dẫn dưới `/vendor` | Ném ngoại lệ ngay nếu `path` là `/vendor` hoặc bắt đầu bằng `/vendor/`, tránh đụng tài nguyên tĩnh `/vendor/tinoleaf/`. |
| Sai mã màu | Ném ngoại lệ ngay nếu `brandColor` hoặc `chromeColor` không đúng dạng `#rrggbb`. |

## Nhiều Laravel `authGuard` {#nhieu-auth-guard}

Để tách riêng bảng người dùng (ví dụ `admin_users` và `partner_users`), khai báo guard trong `config/auth.php` rồi gắn `->authGuard('partner')` trên `PanelProvider` tương ứng:

```php check="Panel"
$panel
    ->id('partner')
    ->path('/partner')
    ->authGuard('partner')
    ->access([PartnerPanelPolicy::class, 'viewPanel']);
```

Mỗi guard giữ phiên đăng nhập riêng; bộ chuyển panel trên `_schema` chỉ liệt kê các panel dùng chung guard với panel hiện tại.

## Sinh resource theo panel với `--panel` {#co-panel-cli}

Lệnh `make:tinoleaf-resource` nhận cờ tuỳ chọn `--panel=<slug>` (mặc định `admin`):

```sh
php artisan make:tinoleaf-resource StockMovement --generate --panel=warehouse
```

- Lệnh ghi tệp resource vào `app/Tinoleaf/Warehouse/Resources/StockMovementResource.php` và in dòng `->resource(StockMovementResource::class)` cho `WarehousePanelProvider`.
- Tệp Policy nằm ở `app/Policies/StockMovementPolicy.php`; nếu tệp Policy đã tồn tại từ panel khác, lệnh giữ nguyên không ghi đè.
- Giá trị `--panel` bắt buộc là slug hợp lệ (`[a-z0-9-]`, tối đa 64 ký tự, không bắt đầu bằng `-`).

:::cards
- panels | Panel | Xem toàn bộ phương thức cấu hình `Panel`, màu thương hiệu và logo.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem danh sách quy tắc `Panel::check()` và `php artisan tinoleaf:check`.
- access | Phân quyền và truy cập | Hiểu cách `access`, `loginGuard` và Laravel Policy phối hợp với nhau.
:::
