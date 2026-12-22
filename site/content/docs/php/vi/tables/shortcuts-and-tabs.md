---
title: Dải lối tắt và góc nhìn đã lưu
navTitle: Lối tắt & tab đếm
groupTitle: Hướng dẫn
description: Gộp các tab lọc định sẵn TableTab có huy hiệu số đếm bất đồng bộ và các lối tắt cá nhân hoặc chia sẻ nhóm SavedViews vào một dải PageTabs duy nhất trong PHP.
order: 52.5
---

Trên các bảng vận hành nhiều trạng thái như đơn hàng hay kho hàng, Tinoleaf gộp cả hai nhu cầu vào **một dải `"Lối tắt"` duy nhất** (`PageTabs`): bên trái là các tab lọc định sẵn `TableTab` của lập trình viên (có huy hiệu đếm tải bất đồng bộ từ `GET {path}/_tab-counts/{resource}` không bao giờ chặn bảng `_rows`), nối tiếp ngay trên cùng dải đó là các lối tắt đã lưu của nhóm và của từng cá nhân (`SavedViews`). Khi người dùng thêm điều kiện lọc làm trạng thái khác với tab đang đứng, nút mảnh **`+ Lưu lối tắt`** tự hiện ở cuối dải.

:::showcase table-shortcuts

## Bật `SavedViews` và migration trên Panel {#bat-saved-views}

Gói `tinovn/tinoleaf` tự đăng ký sẵn migration tạo bảng `tinoleaf_saved_views` qua `TinoleafMigrations::createSavedViewsTable()` (chạy cùng `php artisan migrate`). Bật `$panel->savedViews(..)` trong `PanelProvider`: quyền `->canShare(..)` mặc định là **từ chối (`false`)**, nên nhân viên thường vẫn tạo/sửa/xoá được lối tắt cá nhân và chỉ những tài khoản được callback cho phép mới quản lý được lối tắt chia sẻ nhóm:

```php check="Panel,SavedViews,savedViews,canShare"
use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Panel;
use Tinoleaf\Tables\SavedViews;

$panel->savedViews(
    SavedViews::make()->canShare(
        static fn (Authenticatable $user): bool => (bool) ($user->is_admin ?? false),
    ),
);
```

## Khai báo `TableTab` và `->savedViews()` trên bảng {#khai-bao-tab}

Trong `Resource::table(Table $table)`, gọi `->tabs([...])` (hoặc nối nhiều `->tab(..)`) cùng `->savedViews()`. `TableTab::all($label)` tạo tab không thu hẹp điều kiện (giữ nguyên toàn bộ phạm vi `Resource::query($user)`), còn `TableTab::make($slug, $label)->query(fn (Builder $q, Authenticatable $user) => ...)` thu hẹp thêm trong ngoặc kín qua `RecordScope::narrow`. Chỉ các tab bật `->badge()` mới chạy câu đếm tại `/_tab-counts/{resource}`:

{{php-snippet:order-shortcuts-tabs}}

Chọn tab mở mặc định bằng `->defaultTab('slug')` (mặc định là tab đầu tiên) và đặt màu cảnh báo `Color::Danger` cho tồn kho thấp như trên `ProductResource`:

```php check="Table,TableTab,Color,tabs,all,query,badge,badgeColor,defaultTab,savedViews,Danger"
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Tinoleaf\Schema\Color;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tables\TableTab;

Table::make()
    ->savedViews()
    ->tabs([
        TableTab::all('Tất cả'),
        TableTab::make('selling', 'Đang bán')
            ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('products.is_visible', true)),
        TableTab::make('low-stock', 'Sắp hết hàng')
            ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('products.stock', '<=', 5))
            ->badge()
            ->badgeColor(Color::Danger),
    ])
    ->defaultTab('all');
```

## Kiểm tra lúc khởi động (`Panel::check()`) {#panel-check}

- Gọi `Table::savedViews()` trên một `Panel` chưa bật `$panel->savedViews(..)` sẽ ném `PanelConfigurationException` ngay lúc `boot()`.
- Mỗi bảng khai tối đa `12` tab; `slug` phải theo khuôn kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`) và không trùng; nhãn dài `1..60` ký tự sau khi cắt khoảng trắng; `defaultTab` phải khớp một `slug` đã khai; tab không phải `TableTab::all(..)` bắt buộc gắn `->query(..)`.
- `RelationManager` kế thừa bảng từ resource đích tự động bỏ `tabs`, `default_tab` và `saved_views` (`withoutShortcuts()`); khai báo trực tiếp trên bảng riêng của `RelationManager` hoặc `PageTable` (`CustomPage`) sẽ bị `Panel::check()` từ chối.

## Bảo mật phạm vi dữ liệu và hợp đồng HTTP {#bao-mat}

- **Không bao giờ vượt phạm vi `Resource::query($user)`:** lối tắt chỉ lưu cấu hình bộ lọc (`SavedViewState`: `tab`, `q`, `filters`, `rules`, `sort`, `dir`, `column_order`, `hidden_columns`), không bao giờ lưu khoá bản ghi hay kết quả truy vấn. Khi quản trị viên chia sẻ lối tắt nhóm và nhân viên phạm vi hẹp mở lối tắt đó, `/_rows`, `/_export` và `/_tab-counts` đều chạy trên `Resource::query($viewer)` của chính người đang xem.
- **Cô lập lối tắt cá nhân (`404`) và kiểm quyền nhóm (`403` trước `422`):** đọc, sửa hoặc xoá lối tắt cá nhân của người khác luôn trả `404` ở mọi phương thức (kể cả quản trị viên). Gửi `is_shared: true` hoặc sửa/xoá lối tắt nhóm khi `canShare` trả `false` sẽ bị chặn `403` trước bước kiểm `422`.
- **Kiểm chứng `state` và giới hạn tài nguyên:** thân JSON tối đa `16 KB`, tên `1..60` ký tự, tối đa `50` lối tắt mỗi người mỗi resource (`50` lối tắt nhóm mỗi resource), giới hạn tần suất ghi qua `RateLimiter` (`429`), và mọi trường trong `state` đều qua cùng bộ kiểm như `_rows` và `_table-preferences`. Cột hoặc tab cũ đã gỡ ở bản mới được lọc sạch tự động khi đọc `GET /_views/{resource}`.

:::cards
- tables/advanced-filters | Câu điều kiện nâng cao | Ghép điều kiện `và`/`hoặc` rồi lưu thẳng thành lối tắt một chạm trên dải PageTabs.
- tables/customizing-tables | Tuỳ chỉnh bảng | Lưu kèm thứ tự cột và cột ẩn trong lối tắt mà không ghi đè tuỳ chỉnh cá nhân.
:::
