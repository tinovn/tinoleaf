---
title: BooleanEntry
navTitle: BooleanEntry
groupTitle: Mục xem chi tiết
description: Mục đúng/sai chỉ đọc cho cột boolean trong PHP, hiển thị nhãn trạng thái Có/Không hoặc cặp nhãn nghiệp vụ tuỳ chỉnh.
order: 55.5
---

`BooleanEntry::make($column)` đọc cột boolean trên model Eloquent và hiển thị nhãn trạng thái chỉ đọc `StatusBadge` màu xanh (`ok`) khi đúng và trung tính (`off`) khi sai. Mặc định dùng chữ theo ngôn ngữ panel (`Có` / `Không` tiếng Việt, `Yes` / `No` tiếng Anh) và có thể thay bằng nhãn nghiệp vụ qua `->trueLabel(..)` và `->falseLabel(..)`.

:::showcase entry-boolean

## Cách dùng {#cach-dung}

```php check="InfolistSection,BooleanEntry,entry,label,trueLabel,falseLabel"
InfolistSection::make('Trạng thái')
    ->entry(
        BooleanEntry::make('is_visible')
            ->label('Hiển thị cửa hàng')
            ->trueLabel('Đang hiện')
            ->falseLabel('Đang ẩn')
    );
```

## Các tuỳ chọn {#tuy-chon}

### `BooleanEntry::make` {#make}

Khởi tạo mục boolean từ tên cột boolean (nên khai báo `'is_visible' => 'boolean'` trong `$casts` của model).

```php check="BooleanEntry"
BooleanEntry::make('is_visible');
```

### `trueLabel` và `falseLabel` {#nhan-tuy-chinh}

Đặt văn bản hiển thị tương ứng khi giá trị là `true` hoặc `false`. Bỏ trống để dùng cặp mặc định `Có` / `Không` (`Yes` / `No`).

```php check="BooleanEntry,trueLabel,falseLabel"
BooleanEntry::make('is_visible')
    ->trueLabel('Đang hiện')
    ->falseLabel('Đang ẩn');
```

### `label`, `columnSpanFull` {#common}

Đặt nhãn mục và cho phép chiếm trọn hàng ngang trong section nhiều cột.

```php check="BooleanEntry,label,columnSpanFull"
BooleanEntry::make('is_visible')
    ->label('Cửa hàng')
    ->columnSpanFull();
```

:::cards
- tables/toggle-column | ToggleColumn | Cột công tắc chỉ đọc tương ứng trên bảng danh sách PHP.
- forms/toggle | Toggle | Công tắc bật tắt tương ứng trên biểu mẫu PHP.
:::
