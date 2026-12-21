---
title: BadgeEntry
navTitle: BadgeEntry
groupTitle: Mục xem chi tiết
description: Mục nhãn trạng thái ngữ nghĩa trong PHP, ánh xạ giá trị chuỗi sang StatusBadge có chữ rõ nghĩa và 5 sắc thái Tinoleaf\Schema\Color.
order: 55.4
---

`BadgeEntry::make($column)` ánh xạ giá trị trạng thái thô của bản ghi sang nhãn văn bản rõ nghĩa bên trong `StatusBadge` cùng năm màu ngữ nghĩa `Color` (`Color::Success`, `Color::Warning`, `Color::Danger`, `Color::Info`, `Color::Neutral`). Giá trị chưa khai báo tự lùi về nhãn trung tính với văn bản gốc, còn `null` hiển thị `—`.

:::showcase entry-badge

## Cách dùng {#cach-dung}

```php check="BadgeEntry,label,option,Color"
BadgeEntry::make('status')
    ->label('Trạng thái')
    ->option('new', 'Chờ xử lý', Color::Warning)
    ->option('ship', 'Đang giao', Color::Info)
    ->option('done', 'Hoàn tất', Color::Success)
    ->option('cancel', 'Đã huỷ', Color::Danger)
    ->option('draft', 'Nháp', Color::Neutral);
```

## Các tuỳ chọn {#tuy-chon}

### `BadgeEntry::make` {#make}

Khởi tạo mục nhãn trạng thái từ tên cột trên model; giá trị được so khớp dạng chuỗi với danh sách `option`.

```php check="BadgeEntry"
BadgeEntry::make('status');
```

### `option` và `options` {#option}

Đăng ký từng ánh xạ `(giá_trị_thô, nhãn_hiển_thị, Color)` bằng `->option(..)` nối tiếp hoặc truyền mảng `BadgeOption` vào `->options([...])`.

```php check="BadgeEntry,option,Color"
BadgeEntry::make('status')
    ->option('new', 'Chờ xử lý', Color::Warning)
    ->option('done', 'Hoàn tất', Color::Success);
```

### `label`, `columnSpanFull` {#common}

Đặt nhãn hiển thị của mục và tuỳ chọn chiếm trọn hàng trong section nhiều cột.

```php check="BadgeEntry,label,columnSpanFull"
BadgeEntry::make('status')
    ->label('Trạng thái')
    ->columnSpanFull();
```

:::cards
- tables/badge-column | BadgeColumn | Cột nhãn trạng thái tương ứng trên bảng danh sách PHP.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ năm sắc thái `Color`.
:::
