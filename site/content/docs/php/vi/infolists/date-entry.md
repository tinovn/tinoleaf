---
title: DateEntry
navTitle: DateEntry
groupTitle: Mục xem chi tiết
description: Mục ngày và ngày giờ chỉ đọc trong PHP với DateEntry, hỗ trợ chọn định dạng date() hoặc datetime() và hiển thị thẻ <time> theo múi giờ panel.
order: 55.6
---

`DateEntry::make($column)` đọc cột ngày hoặc ngày giờ trên model Eloquent và phát `format: "datetime"` (mặc định, hoặc tự suy `"date"` từ `$casts` kiểu `date`), đồng thời cho phép chỉ định tường minh qua `->date()` hoặc `->datetime()`. Bộ hiển thị vẽ thẻ ngữ nghĩa `<time dateTime="...">` theo ngôn ngữ và múi giờ của panel (`14/12/2026 09:30` tiếng Việt, `14 Dec 2026, 09:30` tiếng Anh).

:::showcase entry-date

## Cách dùng {#cach-dung}

```php check="InfolistSection,DateEntry,entry,label,columnSpanFull"
InfolistSection::make('Thông tin đơn hàng')
    ->entry(DateEntry::make('placed_at')->label('Đặt lúc')->columnSpanFull());
```

## Các tuỳ chọn {#tuy-chon}

### `DateEntry::make` {#make}

Khởi tạo mục thời gian từ tên cột ngày hoặc ngày giờ trên model.

```php check="DateEntry"
DateEntry::make('placed_at');
```

### `date` và `datetime` {#format}

Chọn tường minh `->date()` (chỉ hiển thị ngày, `format: "date"`) hoặc `->datetime()` (hiển thị cả ngày và giờ, `format: "datetime"`).

```php check="DateEntry,date,datetime"
DateEntry::make('delivery_date')->date();
DateEntry::make('placed_at')->datetime();
```

### `label` {#label}

Đặt nhãn hiển thị của mục thời gian.

```php check="DateEntry,label"
DateEntry::make('placed_at')->label('Đặt lúc');
```

### `columnSpanFull` {#column-span-full}

Cho mục chiếm trọn một hàng trong section nhiều cột.

```php check="DateEntry,columnSpanFull"
DateEntry::make('placed_at')->columnSpanFull();
```

:::cards
- tables/date-column | DateColumn | Cột ngày và ngày giờ tương ứng trên bảng danh sách PHP.
- forms/date-time-picker | DateTimePicker | Ô chọn ngày giờ RFC 3339 theo múi giờ panel.
:::
