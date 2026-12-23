---
title: BadgeColumn
navTitle: BadgeColumn
groupTitle: Cột bảng
description: Cột nhãn trạng thái ngữ nghĩa trong PHP, ánh xạ giá trị chuỗi sang StatusBadge có chữ rõ ràng và 5 sắc thái Tinoleaf\Schema\Color.
order: 50.4
---

`BadgeColumn::make($column)` ánh xạ giá trị trạng thái thô của bản ghi sang nhãn văn bản rõ nghĩa bên trong `StatusBadge` cùng 5 sắc thái `Color` (`Color::Success`, `Color::Warning`, `Color::Danger`, `Color::Info`, `Color::Neutral`), đảm bảo trạng thái không bao giờ chỉ phân biệt qua màu sắc.

:::showcase column-badge

## Cách dùng {#cach-dung}

{{php-snippet:order-badge}}

## Các tuỳ chọn {#tuy-chon}

### `BadgeColumn::make` {#make}

Khởi tạo cột nhãn trạng thái từ tên cột trạng thái trên model.

```php check="BadgeColumn"
BadgeColumn::make('status');
```

### `option` và `options` {#option}

Đăng ký từng ánh xạ `(giá_trị_thô, nhãn_hiển_thị, Color)` bằng `->option(..)` nối tiếp hoặc truyền danh sách `BadgeOption` vào `->options([...])`.

```php check="BadgeColumn,option,Color"
BadgeColumn::make('status')
    ->option('new', 'Chờ xử lý', Color::Warning)
    ->option('ship', 'Đang giao', Color::Info)
    ->option('paid', 'Đã thanh toán', Color::Success)
    ->option('cancel', 'Đã huỷ', Color::Danger)
    ->option('draft', 'Nháp', Color::Neutral);
```

### `label`, `sortable`, `hideBelow` {#common}

Đặt tiêu đề cột, bật sắp xếp theo cột gốc và ẩn dưới điểm ngắt màn hình.

```php check="BadgeColumn,label,sortable,hideBelow,Breakpoint"
BadgeColumn::make('status')
    ->label('Trạng thái')
    ->sortable()
    ->hideBelow(Breakpoint::Md);
```

### `editable` và `editableOptions` {#editable}

Bật đổi trạng thái trực tiếp trong ô bằng hộp chọn trong `Popover`, kế thừa lựa chọn tĩnh từ trường `Select` hoặc `Radio` cùng tên trong `Resource::form()`. Dùng `->editableOptions([...])` khi chỉ cho phép chuyển nhanh sang một tập con trạng thái hợp lệ.

```php check="BadgeColumn,Color,option,editable,editableOptions"
BadgeColumn::make('status')
    ->option('new', 'Chờ xử lý', Color::Warning)
    ->option('ship', 'Đang giao', Color::Info)
    ->option('paid', 'Đã thanh toán', Color::Success)
    ->editable();

BadgeColumn::make('status')
    ->option('new', 'Chờ xử lý', Color::Warning)
    ->option('ship', 'Đang giao', Color::Info)
    ->editableOptions([
        'new' => 'Chờ xử lý',
        'ship' => 'Đang giao',
    ]);
```

### `plain` {#plain}

Hiện nhãn thành chữ thường, không có nền và màu. Dùng cho loại, nhóm, chu kỳ, là những thứ không phải trạng thái. Bộ lọc, sửa tại chỗ và xuất CSV chạy như với nhãn. `BadgeEntry` có cùng tuỳ chọn.

```php check="BadgeColumn,Color,option,plain"
BadgeColumn::make('unit')
    ->option('box', 'Hộp', Color::Neutral)
    ->option('piece', 'Cái', Color::Neutral)
    ->plain();
```

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/orders?filter[status]=new')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/inline-editing | Sửa trực tiếp trong ô | Đổi trạng thái ngay trên bảng với kiểm quyền từng dòng.
- tables/select-filter | SelectFilter | Kết hợp `SelectFilter::make('status')->chips()` để lọc nhanh theo trạng thái.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ 5 giá trị `Color`.
:::
