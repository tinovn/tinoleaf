---
title: Trang tuỳ biến
navTitle: Trang tuỳ biến
description: Dựng các màn nghiệp vụ độc lập (kind = "custom") trên Panel PHP bằng cách ghép dải widget, bảng dữ liệu gắn Resource và biểu mẫu độc lập có kiểm luật Validator, kèm kiểm quyền mặc định từ chối.
order: 83
---

Khi một màn quản trị không gắn cứng với vòng đời CRUD của một bản ghi Eloquent đơn lẻ — chẳng hạn trang **Vận hành ca**, bảng đối soát nhanh hay trang cấu hình nghiệp vụ — bạn tạo `Tinoleaf\Pages\CustomPage` bằng `CustomPage::make($slug, $title)` và đăng ký lên panel qua `->customPage(...)`. Trang phát hợp đồng JSON `schema/v1` thuần (`page.kind = "custom"`), ghép từ ba loại khối chuẩn (`widgets`, `table`, `form`) trên lưới Tino Design System mà không chèn bất kỳ HTML hay script tuỳ ý nào từ máy chủ.

:::showcase custom-page

## Khai báo và đăng ký `CustomPage` {#khai-bao-custom-page}

Trong ứng dụng mẫu Shop PHP, trang **Vận hành ca** (`/admin/shift-ops`) nằm dưới nhóm điều hướng `'Bán hàng'`, kết hợp dải KPI trong ca, bảng đơn chờ xác nhận, sổ bàn giao ca lưu cache và nút nhắc bếp ở đầu trang:

{{php-snippet:custom-page-shift-ops}}

Bạn có thể gắn `->customPage(...)` ở mức gốc `Panel`, bên trong `->navigationGroup(...)` hoặc bên trong `->cluster(...)` / `->clusterSection(...)`:

```php check="Panel,CustomPage,Icon,access,navigationGroup,customPage,cluster,clusterSection"
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Schema\Icon;

$panel
    ->access([AdminPanelPolicy::class, 'viewPanel'])
    ->navigationGroup('Bán hàng')
    ->resource(OrderResource::class)
    ->customPage(CustomPage::make('shift-ops', 'Vận hành ca')->canAccess([AdminPanelPolicy::class, 'viewPanel']))
    ->cluster('cai-dat', 'Cài đặt', Icon::Gear)
    ->clusterSection('Vận hành')
    ->customPage(CustomPage::make('store-prefs', 'Tuỳ chọn cửa hàng')->canAccess([AdminPanelPolicy::class, 'viewPanel']));
```

## Ba loại khối nội dung (`blocks`) {#ba-loai-khoi}

Các khối hiển thị theo đúng thứ tự bạn khai báo trên `CustomPage`:

| Phương thức trên `CustomPage` | Khối schema (`CustomPageBlock`) | Endpoint dữ liệu | Công dụng & phạm vi quyền |
| --- | --- | --- | --- |
| `->widgets($id, [...])` / `->widgetsTitled($id, $title, [...])` | `type: "widgets"` | `GET {path}/_widgets/{widget}` | Dựng lưới `StatsWidget`, `ChartWidget` và `TableWidget`. Widget không qua `canView` tự bị lọc khỏi schema (nhóm rỗng bị ẩn). |
| `->table(PageTable::make($id, $title, Resource::class) ..)` | `type: "table"` | `GET {path}/_pages/{page}/_tables/{block}` | Bảng chỉ đọc bắt buộc gắn với một lớp `Tinoleaf\Resource` đã đăng ký trong cùng panel. Luôn đi qua `Resource::canViewAny($user)` và `Resource::query($user)` trước khi bọc `->narrow(...)` bằng `RecordScope::narrow`. Nhiều bảng trên cùng một trang phân trang, tìm kiếm và lọc độc lập mà không ghi đè URL trang. |
| `->form(PageForm::make($id, $title) ..)` | `type: "form"` | `GET \| PUT {path}/_pages/{page}/_forms/{block}` | Biểu mẫu độc lập nạp giá trị qua `->fill(fn (PageFormContext $ctx): array)` và kiểm luật `->rules([...])` + lưu qua `->save(fn (PageFormContext $ctx, array $data): ActionOutcome)` (kèm `_options/{field}` cho ô chọn quan hệ). Khi `canSave` trả `false` hoặc không khai báo `->save(...)`, mọi ô tự chuyển sang chỉ đọc và ẩn nút Lưu. |

## Thao tác đầu trang và huy hiệu menu {#thao-tac-dau-trang-va-huy-hieu}

- **Huy hiệu số đếm (`->navigationBadge($callback)`):** nhận `Authenticatable $user` và trả `?int`. Giá trị nguyên `> 0` hiện cạnh mục menu trên thanh bên (và cộng vào tổng huy hiệu của `cluster` nếu trang nằm trong nhóm menu).
- **Ẩn khỏi menu (`->hiddenInNavigation()`):** giấu trang khỏi thanh bên và menu con của `cluster`, nhưng vẫn giữ đường dẫn `{path}/{slug}` cùng cổng kiểm quyền `canAccess`.
- **Nút hành động đầu trang (`->headerAction(HeaderAction::make(...))`):** hiển thị trên `PageHeader`, hỗ trợ hộp xác nhận, lý do bắt buộc, biểu mẫu hộp thoại hoặc hành động liên kết (`->url(...)`). Khi bấm, bộ hiển thị gọi `POST {path}/_pages/{page}/_actions/{action}`, hiển thị `toast` và làm mới bảng/widget trên trang mà không xoá dữ liệu người dùng đang nhập dở trên `PageForm`.

## Mặc định từ chối và kiểm tra lúc khởi động (`Panel::check`) {#bao-mat-va-panel-check}

Mọi endpoint của trang tuỳ biến tuân thủ nguyên tắc **mặc định từ chối** và **`403` thắng `422`** (kiểm quyền trước khi đọc hoặc chạy `Validator`, kể cả khi gửi thân rỗng `{}`):

- **Bắt buộc `->canAccess(...)`:** thiếu `canAccess` trên `CustomPage` sẽ bị `Panel::check()` chặn ngay khi ứng dụng `boot()`.
- **Bắt buộc `->canSave(...)` khi có `->save(...)`:** mọi `PageForm` có `save` mà thiếu `canSave` đều dừng khởi động; mọi `HeaderAction` trên trang bắt buộc có `canRun(...)`.
- **Không rò rỉ dòng ngoài phạm vi Resource:** `PageTable` bắt buộc trỏ tới lớp `Resource` đã đăng ký trong cùng panel, tự ẩn khỏi `_schema` khi `!Resource::canViewAny($user)` và trả `403` trên `_tables/{block}` nếu gọi thẳng; truy vấn luôn đi từ `Resource::query($user)` (chỉ bản ghi sống) rồi mới bọc thêm `->narrow(...)` trong nhóm `WHERE (...)` khép kín.
- **Chặn trường nhạy cảm và ghi đè trường khoá:** `Panel::check()` và `php artisan tinoleaf:check` từ chối mọi cột hoặc trường nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …) trên `PageTable` và `PageForm`, đồng thời cấm `FileUpload` và `MultiSelect::belongsToMany` trên `PageForm`. Lúc chạy thật, `GET _forms/{block}` chỉ chiếu các trường khai báo trên form và `PUT _forms/{block}` chặn ghi đè các trường đang bị ẩn/khoá bởi `visibleWhen` / `disabledWhen` so với dữ liệu `fill` hiện tại.
- **Chống trùng slug:** slug của `CustomPage` phải đúng chuẩn `Slug` và không trùng bất kỳ `Resource`, `Cluster` hay tên dành riêng (`dashboard`, `profile`, `login`, `logout`, tiền tố `_`).

:::cards
- panels | Tổng quan Panel | Xem lại toàn bộ phương thức cấu hình `Panel`, nhóm điều hướng và `cluster`.
- panels/boot-checks | Kiểm tra lúc khởi động | Danh sách đầy đủ các quy tắc `Panel::check()` và `php artisan tinoleaf:check`.
- widgets | Widget bảng điều khiển | Dựng `StatsWidget`, `ChartWidget` và `TableWidget` dùng lại trên `CustomPage`.
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `HeaderAction` có hộp xác nhận, biểu mẫu nhập liệu và `ActionOutcome`.
:::
