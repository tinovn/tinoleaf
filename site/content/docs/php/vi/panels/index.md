---
title: Panel
navTitle: Tổng quan
sectionTitle: Panel
description: Cấu hình đường dẫn URL, tên thương hiệu, màu thương hiệu, logo cùng nguồn, ngôn ngữ, múi giờ, nhóm menu, resource và widget cho Panel PHP.
order: 80
---

Mỗi lớp con của `Tinoleaf\PanelProvider` định nghĩa một khu quản trị hoàn chỉnh gắn tại một tiền tố đường dẫn (như `/admin`). Triển khai phương thức `panel(Panel $panel): Panel` và đăng ký lớp provider đó trong `bootstrap/providers.php`.

```php file="app/Providers/AdminPanelProvider.php" check="PanelProvider,Panel,Locale,LoginHero,ContextPicker,Profile,Icon"
<?php

declare(strict_types=1);

namespace App\Providers;

use App\Models\User;
use App\Policies\AdminPanelPolicy;
use App\Tinoleaf\Admin\Resources\CategoryResource;
use App\Tinoleaf\Admin\Resources\CustomerResource;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use App\Tinoleaf\Admin\Resources\StaffResource;
use App\Tinoleaf\Admin\Resources\TagResource;
use App\Tinoleaf\Admin\Widgets\DashboardWidgets;
use Tinoleaf\ContextPicker;
use Tinoleaf\LoginHero;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Profile;
use Tinoleaf\Schema\Icon;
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
            ->staffArea()
            ->compactTopbar()
            ->loginHero(
                LoginHero::make('/login-hero.svg')
                    ->label('Không gian cửa hàng')
                    ->title('Quản lý đơn hàng và hàng hoá tại một nơi.')
                    ->text('Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng.'),
            )
            ->contextPicker(ContextPicker::make('Cửa hàng làm việc', '/shop/working-store'))
            ->userRoles(static fn (User $user): string => StaffResource::roleLabel($user->role))
            ->databaseNotifications()
            ->globalSearchPlaceholder('Tìm đơn hàng, sản phẩm, khách hàng')
            ->profile(Profile::make()->twoFactor('Shop')->sessions())
            ->access([AdminPanelPolicy::class, 'viewPanel'])
            ->loginGuard([AdminPanelPolicy::class, 'loginGuard'])
            ->navigationGroup('Bán hàng')
            ->resource(OrderResource::class)
            ->resource(CustomerResource::class)
            ->navigationGroup('Hàng hoá')
            ->resource(ProductResource::class)
            ->resource(TagResource::class)
            ->cluster('cai-dat', 'Cài đặt', Icon::Gear)
            ->clusterSection('Hàng hoá')
            ->resource(CategoryResource::class)
            ->clusterSection('Cửa hàng')
            ->resource(StaffResource::class)
            ->widgets([
                DashboardWidgets::numbers(),
                DashboardWidgets::revenueChart(),
                DashboardWidgets::latestOrders(),
                DashboardWidgets::pendingOrders(),
            ]);
    }
}
```

## Tất cả phương thức trên `Panel` {#tuy-chon-panel}

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `Panel::make(string $id)` / `->id($id)` | — | Đặt mã `id` duy nhất cho panel và đường dẫn mặc định `"/$id"` |
| `->path('/admin')` | `"/$id"` | Tiền tố URL phục vụ trang khung HTML và toàn bộ endpoint JSON |
| `->assetPrefix('/app')` | `''` | Tiền tố tuỳ chọn ghép vào URL `/vendor/tinoleaf/` trong khung HTML khi đứng sau reverse proxy |
| `->authGuard('web')` | Guard mặc định của app | Chọn Laravel auth guard riêng cho panel (hữu ích khi có nhiều bảng người dùng) |
| `->brand('Shop')` | `$id` | Tên thương hiệu ở đầu thanh bên, trang đăng nhập và thẻ `<title>` trình duyệt |
| `->logo('/logo.svg')` | `''` (lá Tinoleaf) | Đường dẫn ảnh logo cùng nguồn; thay lá Tinoleaf ở thanh bên, đầu thẻ đăng nhập và khối minh hoạ trang đăng nhập (trừ khi bật `loginScene()` hoặc `loginHero()`) |
| `->loginScene()` | Tắt | Giữ hình lá 3D (theo `chromeColor` nếu có) cùng chữ mặc định ở khối minh hoạ trang đăng nhập kể cả khi đã đặt `logo()` |
| `->loginHero(LoginHero::make(..))` | `null` | Thay khối minh hoạ trang đăng nhập bằng ảnh cùng nguồn kèm `label()`, `title()` và `text()` tuỳ chọn (loại trừ với `loginScene()`) |
| `->compactTopbar()` | Tắt | Đưa nút đổi sáng/tối, chọn ngôn ngữ và `environmentLabel` từ thanh trên vào menu tài khoản ở mọi độ rộng |
| `->contextPicker(ContextPicker::make(..))` | `null` | Gắn bộ chọn ngữ cảnh làm việc (`TopbarPicker`) ở bên trái thanh trên, nối với endpoint `GET`/`PUT` cùng nguồn |
| `->brandColor('#1a40a0')` | `''` (xanh Tino) | Màu thương hiệu dạng `#rrggbb` cho nút chính, mục menu đang chọn và chữ thương hiệu, tự tính đạt tương phản WCAG AA trên sáng và tối |
| `->chromeColor('#0f2a6e')` | `''` (khung mặc định) | Màu nền khung dạng `#rrggbb` cho thanh bên, thanh trên và khối minh hoạ trang đăng nhập, độc lập với `brandColor` |
| `->locale(Locale::Vi)` | `Locale::Vi` | Ngôn ngữ mặc định cho giao diện và thông báo máy chủ (`Locale::Vi` hoặc `Locale::En`) |
| `->timezone('...')` | `'Asia/Ho_Chi_Minh'` | Múi giờ IANA hiển thị ngày giờ và truyền vào `WidgetContext::$timezone` |
| `->access($callback)` | Bắt buộc | `Closure` hoặc `[PolicyClass::class, 'method']` quyết định ai được phép vào panel |
| `->loginGuard($callback)` | `null` (`true`) | Kiểm trạng thái tài khoản lúc đăng nhập và trên mọi request |
| `->staffArea()` | Tắt | Đánh dấu khu vận hành nội bộ (hiển thị huy hiệu nhân viên ở thanh trên) |
| `->environmentLabel('Staging')` | `''` | Chip môi trường dài `1..40` ký tự ở thanh trên (hoặc trong menu tài khoản khi bật `compactTopbar()`) |
| `->userRoles($callback)` | `null` | Trả chuỗi vai trò hiển thị dưới tên tài khoản trên menu tài khoản |
| `->profile(Profile::make())` | Tắt | Bật trang hồ sơ tài khoản, đổi mật khẩu, xác thực 2 bước TOTP và quản lý phiên |
| `->databaseNotifications()` | Tắt | Bật chuông thông báo từ bảng `tinoleaf_notifications` (chu kỳ kiểm bằng `->notificationsPollSeconds(30..300)`) |
| `->demoLogin($label, $email, $password)` | Tắt | Thêm nút điền nhanh tài khoản thử nghiệm trên trang đăng nhập (tối đa 5, chỉ nên bật ở môi trường demo) |
| `->navigationGroup('...')` | Không nhóm | Mở nhóm tiêu đề ở thanh bên (đóng cluster nếu đang mở) |
| `->cluster($slug, $label, $icon)` | — | Tạo mục nhóm menu riêng trên thanh bên kèm menu con bên trong |
| `->clusterSection('...')` | Không tiêu đề | Mở phần có tiêu đề trong menu con của cluster đang mở |
| `->resource(ProductResource::class)` / `->resources([...])` | — | Đăng ký một hoặc nhiều lớp con `Tinoleaf\Resource` theo thứ tự menu |
| `->widget($w)` / `->widgets([...])` | — | Thêm `StatsWidget`, `ChartWidget` hoặc `TableWidget` lên trang tổng quan |
| `->globalSearchPlaceholder('...')` | Mặc định theo ngôn ngữ | Chữ gợi ý trong ô tìm kiếm toàn panel (`⌘K`) trên `Topbar` |

## Màu thương hiệu, màu khung và logo {#mau-thuong-hieu-va-logo}

Mỗi panel có thể mang màu thương hiệu, màu khung và ảnh logo riêng mà không cần chỉnh CSS hay dựng lại bộ hiển thị React:

```php file="app/Providers/WarehousePanelProvider.php" check="Panel,BrandColor,ChromeColor,Logo,LoginScene"
return $panel
    ->id('warehouse')
    ->path('/warehouse')
    ->brand('Bếp & Kho')
    ->brandColor('#0f766e')
    ->chromeColor('#134e4a')
    ->logo('/images/warehouse-logo.svg')
    ->loginScene()
    ->access([WarehousePanelPolicy::class, 'viewPanel']);
```

- **Màu thương hiệu (`->brandColor('#rrggbb')`):** `Panel::check()` kiểm định dạng `#` kèm 6 chữ số thập lục phân ngay lúc `boot()`. Bộ hiển thị áp biến CSS qua CSSOM (không chèn thẻ `<style>`, tương thích CSP) và tự cân chỉnh tương phản **WCAG 2.1 AA (≥ 4,5:1)** ở cả sáng lẫn tối.
- **Màu khung (`->chromeColor('#rrggbb')`):** độc lập hoàn toàn với `brandColor`, nhuộm thanh bên, thanh trên và khối minh hoạ đăng nhập ở cả chế độ sáng và tối với tương phản chữ/nền ≥ 4,5:1.
- **Logo cùng nguồn (`->logo('/...')`):** ảnh phải nằm cùng nguồn (`img-src 'self' data:`). Khi đặt, logo thay cho lá Tinoleaf ở thanh bên, đầu trang đăng nhập và mặc định thay cho lá 3D ở khối minh hoạ (trừ khi bật `->loginScene()` hoặc `->loginHero(...)`).

## Thanh trên gọn và chọn ngữ cảnh làm việc {#thanh-tren-va-ngu-canh}

```php check="Panel,CompactTopbar,LoginHero,ContextPicker"
$panel
    ->compactTopbar()
    ->loginHero(
        LoginHero::make('/anh/dang-nhap.svg')
            ->label('Không gian điều hành')
            ->title('Quản lý hoạt động theo từng đơn vị.')
            ->text('Số liệu và bản ghi lọc theo đơn vị đang chọn trên thanh trên.'),
    )
    ->contextPicker(ContextPicker::make('Đơn vị làm việc', '/quan-ly/_don-vi-lam-viec'));
```

- **`->compactTopbar()`:** gom nút đổi sáng/tối, đổi ngôn ngữ và `environmentLabel` vào menu tài khoản (`AccountMenu`) để nhường chỗ cho bộ chọn ngữ cảnh và ô tìm kiếm `⌘K`.
- **`->contextPicker(ContextPicker::make($label, $endpoint))`:** ứng dụng viết hai route Laravel JSON tại `$endpoint` (cùng nhóm `web` có session và CSRF) trả về `Tinoleaf\Schema\ContextChoices` gồm `Tinoleaf\Schema\ContextOption`:
  - `GET {$endpoint}` trả `200` `ContextChoices` (`value`, `all_label`, `options` tối đa 500 mục). Bộ chọn chỉ hiện khi có ít nhất 2 lựa chọn.
  - `PUT {$endpoint}` nhận `{ "value": string | null }`, lưu vào session và trả `204` (hoặc `422 { "message": "..." }`). Khi nhận `204`, bộ hiển thị làm mới dữ liệu và tự quay về trang chủ panel nếu bản ghi đang mở trả `403`/`404`.

## Nhóm menu (`cluster`) {#nhom-menu}

Khi khu quản trị có nhiều resource cấu hình phụ (như danh mục, nhân viên), dùng `->cluster($slug, $label, $icon)` và `->clusterSection($label)` để gom chúng thành một mục duy nhất trên thanh bên cùng menu con riêng ở các trang bên trong:

- `->cluster(...)` đóng `navigationGroup` hoặc cluster đang mở; mọi `->resource(...)` phía sau thuộc cluster đó cho tới khi gặp `->navigationGroup(...)` hoặc `->cluster(...)` mới.
- Trên thanh bên, cluster chỉ hiện khi còn ít nhất một resource không ẩn (`$hiddenInNavigation = false`) mà người dùng qua `Policy::viewAny($user)`. Số badge của cluster là tổng `navigationBadge($user)` của các resource nhìn thấy.
- `GET {path}/_schema?page=<slug cluster>` trả `page.kind = "cluster"` để bộ hiển thị tự mở mục đầu tiên, hoặc `404` nếu người dùng không có quyền xem mục nào.

## Thông báo kiểm dữ liệu {#thong-bao-kiem-du-lieu}

Khi panel đặt `->locale(Locale::Vi)` (mặc định), Tinoleaf dùng ngôn ngữ tiếng Việt cho câu lỗi kiểm dữ liệu mặc định của Laravel `Validator` trên các endpoint `_records` và `_action` (`422`), đồng thời gắn tên thuộc tính theo nhãn trường khai báo trong `form()` hoặc hộp thoại action. Khi đặt `->locale(Locale::En)`, thông báo mặc định tiếng Anh được giữ nguyên.

:::cards
- panels/multiple-panels | Nhiều panel trong một ứng dụng | Đăng ký nhiều `PanelProvider`, phân quyền theo vai trò, bộ chuyển panel và cờ `--panel`.
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo `globallySearchableColumns()` trên Resource và chữ gợi ý trên `Topbar`.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem toàn bộ quy tắc `Panel::check()` và `php artisan tinoleaf:check`.
- production | Triển khai production | Chạy panel Laravel dưới đường dẫn con với `assetPrefix`, `SESSION_PATH` và nginx.
:::
