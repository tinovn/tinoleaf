---
title: Khoá lạc quan & cảnh báo sửa trùng
navTitle: Khoá lạc quan
groupTitle: Hướng dẫn
description: Bật kiểm tra sửa trùng bản ghi không cần thêm cột CSDL với Resource::$conflictCheck, khoá dòng lockForUpdate() và hộp thoại đối chiếu 409 trên biểu mẫu, sửa nhanh trong ô và thao tác dòng.
order: 44
---

Khi hai quản trị viên cùng mở một bản ghi để chỉnh sửa, người lưu sau có thể vô tình ghi đè thay đổi vừa lưu của người trước. Đặt `protected static bool $conflictCheck = true;` trên lớp `Resource` kích hoạt khoá lạc quan (optimistic locking) trên cả bốn đường ghi bản ghi mà không cần thêm cột `lock_version` vào cơ sở dữ liệu.

## Bật `$conflictCheck` trên Resource {#bat-conflict-check}

Mặc định `Resource::$conflictCheck` là `false` để phản hồi JSON và luồng lưu giữ nguyên 100% như cũ. Bạn bật theo từng resource cần bảo vệ:

```php check="Resource,conflictCheck,Form,TextInput,MoneyInput"
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Resource;

final class ProductResource extends Resource
{
    protected static string $model = Product::class;
    protected static string $slug = 'products';
    protected static string $label = 'Sản phẩm';
    protected static bool $conflictCheck = true;

    public static function form(Form $form): Form
    {
        return $form->fields([
            TextInput::make('name')->label('Tên sản phẩm')->required(),
            MoneyInput::make('price')->label('Giá bán')->vnd()->required(),
        ]);
    }
}
```

Tên trường `_expected_version` được hệ thống giữ riêng cho giao thức kiểm phiên bản; khai báo trường form trùng tên này sẽ bị `Panel::check()` chặn ngay lúc `boot()`.

## Chữ ký phiên bản `v1:<32-hex>` không cần cột phụ {#chu-ky-phien-ban}

Khi `$conflictCheck` bật, máy chủ phát mã phiên bản dạng `v1:<32 ký tự hex>` tại `Record.version` (`GET _records`), `InfolistRecord.version` (`GET _infolist`) và `Row._version` (`GET _rows` cùng bảng con `has_many` có sửa):

- **Không phụ thuộc độ phân giải `updated_at`:** chữ ký `HMAC-SHA256` tách mục đích (`tinoleaf:record-version:v1`) được tính từ `config('app.key')` trên toàn bộ thuộc tính Eloquent model cộng tập khoá đã sắp xếp của mọi bảng nối `MultiSelect::belongsToMany`. Hai lần cập nhật trong cùng một giây trên MySQL `DATETIME(0)`, sửa mảng JSON `Repeater` hay gắn/gỡ thẻ nhiều-nhiều đều đổi mã phiên bản ngay lập tức.
- **Tương thích mềm cho API bên ngoài:** bộ hiển thị Tinoleaf luôn tự gửi `_expected_version` (ở `PATCH _records` và `has_many`) hoặc `expected_version` (ở `PATCH _cell` và `POST _action` đơn bản ghi) khi nhận được mã phiên bản. Nếu một script tích hợp bên ngoài gọi `PATCH` mà không truyền trường này, máy chủ vẫn cho phép lưu bình thường để không làm gãy luồng tự động hoá sẵn có.

## Bảo mật giao dịch và lọc thân `409` {#bao-mat-409}

- **Cùng một giao dịch có khoá dòng:** máy chủ mở giao dịch `DB::connection()->transaction(...)` và đọc bản ghi bằng `->lockForUpdate()` (`SELECT ... FOR UPDATE` trên PostgreSQL và MySQL) qua `Resource::query($user)`, kiểm `Policy::update` (hoặc `canRun` của action) **trước** khi so sánh phiên bản hằng thời gian (`hash_equals`). Người không có quyền luôn nhận `404` hoặc `403`, không bao giờ nhận `409` hay `422`.
- **Chống rò rỉ dữ liệu qua `409 RecordConflictError`:** thân phản hồi `409` chỉ đính kèm `current_data` khi `Policy::view` cho phép; các trường đang ẩn bởi `visibleWhen` (đánh giá trên giá trị thực của máy chủ), trường thông tin xác thực (`password`, `token`, `secret`, `api_key`) và các bản ghi liên quan nằm ngoài `TargetResource::query($user)` đều bị lược bỏ hoặc che về *"Ngoài phạm vi xem"*.

## Cách giao diện xử lý xung đột {#giao-dien-xu-ly}

- **Trang Sửa và hộp thoại `RelationManager`:** giữ nguyên toàn bộ chữ người dùng vừa gõ và mở hộp thoại đối chiếu 3 cột (*Trường*, *Giá trị của bạn*, *Giá trị trên máy chủ*) với huy hiệu phân biệt trường cả hai bên cùng sửa và trường chỉ đổi trên máy chủ. Người dùng có thể **Quay lại biểu mẫu**, **Tải bản mới trên máy chủ** hoặc **Ghi đè thay đổi của tôi** (chỉ gửi các trường người dùng thực sự sửa kèm `current_version` mới, giữ nguyên các trường đồng nghiệp sửa ở chỗ khác).
- **Sửa nhanh trong ô (`InlineEditPopover`) và `ActionDialog`:** giữ mở khung nhập tại chỗ kèm giá trị mới vừa đổi trên máy chủ; bấm **Lưu** / xác nhận lần nữa sẽ cập nhật trên mốc `current_version` mới, hoặc bấm **Huỷ** để làm mới bảng.

:::cards
- forms/validation | Kiểm tra dữ liệu | Kết hợp cập nhật một phần `PATCH` với `Resource::updateRules()` để chỉ ghi đúng các trường người dùng đã chạm vào.
- resources/scoping | Giới hạn phạm vi dòng | Xem cách `Resource::query($user)` bảo vệ cả đường đọc lẫn giao dịch ghi.
- panels/boot-checks | Kiểm tra lúc khởi động | Tra cứu toàn bộ quy tắc kiểm cấu hình của `Panel::check()`.
:::
