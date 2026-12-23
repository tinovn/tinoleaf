---
title: Sửa trực tiếp trong ô
navTitle: Sửa trực tiếp trong ô
groupTitle: Hướng dẫn
description: Bật ->editable() trên TextColumn, NumberColumn, MoneyColumn và BadgeColumn trong PHP để sửa nhanh một trường bằng Popover có kiểm quyền Policy::update, disabledWhen, Resource::rules() và inScope.
order: 51.5
---

Bốn loại cột phổ biến nhất trên bảng danh sách — `TextColumn`, `NumberColumn`, `MoneyColumn` và `BadgeColumn` — hỗ trợ phương thức `->editable()` để người dùng sửa nhanh từng ô ngay trên dòng bảng mà không cần mở trang Sửa toàn bộ biểu mẫu. Bình thường ô vẫn hiển thị chữ, số tiền hoặc `StatusBadge` tĩnh gọn gàng; chỉ khi rê chuột hoặc focus bàn phím vào ô nằm trong `row._can.editable_columns` mới hiện khung nét đứt mảnh và bấm mở `Popover` có hai nút `Huỷ` / `Lưu` tường minh (`Enter` để lưu, `Esc` để huỷ).

`ToggleColumn` cũng sửa được, không qua hộp thoại: xem [ToggleColumn](tables/toggle-column).

:::showcase table-inline-edit

## Khai báo cột `->editable()` {#khai-bao}

Gọi `->editable()` trên cột của `Resource::table()`. Khi khởi động, Tinoleaf tự động ghép cột với trường cùng tên trong `Resource::form()` để kế thừa trọn vẹn siêu dữ liệu nhập liệu (`required`, `min`, `max`, `step`, `maxLength`, `options`), điều kiện `disabledWhen` / `visibleWhen` và toàn bộ luật `Resource::rules($record)` đã gộp với luật của trường biểu mẫu:

{{php-snippet:product-inline-edit}}

Với `BadgeColumn`, danh sách lựa chọn trong `Popover` mặc định lấy từ các lựa chọn tĩnh của trường `Select` hoặc `Radio` tương ứng trong `form()`. Nếu chỉ muốn cho phép chuyển nhanh giữa một tập con trạng thái trên bảng, dùng `->editableOptions([...])`:

```php check="BadgeColumn,Color,label,option,editableOptions"
BadgeColumn::make('status')
    ->label('Trạng thái')
    ->option('new', 'Chờ xử lý', Color::Warning)
    ->option('ship', 'Đang giao', Color::Info)
    ->option('paid', 'Đã thanh toán', Color::Success)
    ->option('cancel', 'Đã huỷ', Color::Neutral)
    ->editableOptions([
        'new' => 'Chờ xử lý',
        'ship' => 'Đang giao',
        'paid' => 'Đã thanh toán',
    ]);
```

## Kiểm tra lúc khởi động (`Panel::check`) {#panel-check}

`Panel::check()` dừng khởi động ngay nếu cấu hình cột `->editable()` rơi vào một trong các trường hợp không an toàn:

- Cột là khoá chính của model, dùng `->belongsTo(..)` / `->relationship(..)`, hoặc có `->url(..)` / `->download()`.
- Tên cột nằm trong `Resource::sensitiveFields()` / `$record->getHidden()` hoặc không khớp với một trường không khoá tĩnh (`->disabled()`) cùng kiểu dữ liệu trong `Resource::form()`.
- Cột `BadgeColumn` ghép với trường `Select` nạp từ xa (`relationship` / `optionsUsing`), hoặc `->editableOptions(..)` rỗng / chứa giá trị nằm ngoài tập lựa chọn tĩnh của trường biểu mẫu.
- Cột `->editable()` đặt trên `TableWidget`, bảng tuỳ chỉnh của `RelationManager`, hoặc `PageTable` trên `CustomPage` (các bảng quan hệ kế thừa mặc định từ `TargetResource::table()` sẽ tự động bỏ cờ `editable`).

## Phân quyền theo dòng và hợp đồng `PATCH /_cell` {#bao-mat}

Ở mỗi dòng của `_rows`, máy chủ tính sẵn `row._can.editable_columns` và loại bỏ các cột không được sửa trên dòng đó (bản ghi đang trong thùng rác, `!Policy::update($user, $record)`, hoặc trường đang bị `disabledWhen` khoá hay `visibleWhen` ẩn theo dữ liệu hiện tại của bản ghi).

Khi người dùng bấm **Lưu**, bộ hiển thị gửi `PATCH {path}/_records/{resource}/{key}/_cell` với thân `{ "column": "<tên_cột>", "value": <giá_trị> }`. Máy chủ thực thi thứ tự bảo mật cứng:

1. Kiểm phiên đăng nhập (`401`), quyền truy cập panel và `Policy::viewAny` (`403`).
2. Nạp bản ghi sống (`deleted_at IS NULL`) qua `Resource::query($user)` — ngoài phạm vi hoặc nằm trong thùng rác trả `404`.
3. Kiểm `Policy::update($user, $record)` **trước** khi giải mã và kiểm thân JSON (`403` luôn thắng `400` / `422`).
4. Chỉ chấp nhận cột khai báo `->editable()` trên `Resource::table()`, kiểm lại `disabledWhen` và `visibleWhen` trên trạng thái hiện tại của bản ghi (`422` nếu trường đang bị khoá/ẩn).
5. Hợp nhất duy nhất trường được sửa vào trạng thái hiện tại của bản ghi và kiểm qua bộ luật gộp `Form` + `Resource::rules($record)` (`422 ValidationError` hiện ngay trong `Popover`, bảo toàn nguyên vẹn bảng trung gian nhiều-nhiều và `Repeater`).
6. Ghi bên trong giao dịch cơ sở dữ liệu (chạy đầy đủ `mutateFormDataBeforeSave` / `afterSave`) và kiểm lại `Resource::query($user)`: nếu giá trị mới đẩy bản ghi ra khỏi phạm vi của người dùng, giao dịch lập tức **rollback** và trả `403`.

## Kiểm thử {#kiem-thu}

```php check="Json,Saved"
$this->actingAs($admin)
    ->patchJson("/admin/_records/products/{$cake->id}/_cell", [
        'column' => 'price',
        'value' => -5000,
    ])
    ->assertStatus(422);

$response = $this->actingAs($admin)
    ->patchJson("/admin/_records/products/{$cake->id}/_cell", [
        'column' => 'price',
        'value' => 415000,
    ])
    ->assertOk();
$saved = Json::decode(Saved::class, $response->getContent());
```

:::cards
- tables/columns | Các loại cột | Tra cứu đủ bảy lớp cột dữ liệu của bảng PHP.
- forms/fields | Trường biểu mẫu | Khoá hoặc ẩn ô sửa nhanh theo trạng thái từng dòng với `disabledWhen` và `visibleWhen`.
:::
