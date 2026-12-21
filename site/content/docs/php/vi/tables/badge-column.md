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

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="BadgeColumn,label,option,Color"
BadgeColumn::make('status')
    ->label('Trạng thái')
    ->option('new', 'Chờ xử lý', Color::Warning)
    ->option('ship', 'Đang giao', Color::Info)
    ->option('paid', 'Đã thanh toán', Color::Success)
    ->option('cancel', 'Đã huỷ', Color::Danger)
    ->option('refund', 'Hoàn tiền', Color::Neutral);
```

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

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/orders?filter[status]=new')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/select-filter | SelectFilter | Kết hợp `SelectFilter::make('status')->chips()` để lọc nhanh theo trạng thái.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ 5 giá trị `Color`.
:::
