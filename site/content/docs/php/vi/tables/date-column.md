---
title: DateColumn
navTitle: DateColumn
groupTitle: Cột bảng
description: Cột ngày và ngày giờ trong PHP với DateColumn, hỗ trợ date() hoặc datetime() và hiển thị trong thẻ <time> theo múi giờ panel.
order: 50.6
---

`DateColumn::make($column)` đọc cột ngày hoặc ngày giờ trên model Eloquent, mặc định phát `format: "datetime"` (hoặc tự suy `"date"` từ `$casts` kiểu `date`) và cho phép chọn tường minh bằng `->date()` hoặc `->datetime()`. Bộ hiển thị vẽ thẻ `<time dateTime="...">` theo ngôn ngữ và múi giờ của panel (`14/12/2026 09:12` tiếng Việt, `14 Dec 2026, 09:12` tiếng Anh).

:::showcase column-date

## Cách dùng {#cach-dung}

```php check="DateColumn,label,sortable,hideBelow,Breakpoint"
DateColumn::make('placed_at')
    ->label('Đặt lúc')
    ->sortable()
    ->hideBelow(Breakpoint::Md);
```

## Các tuỳ chọn {#tuy-chon}

### `DateColumn::make` {#make}

Khởi tạo cột thời gian từ tên cột ngày hoặc ngày giờ.

```php check="DateColumn"
DateColumn::make('placed_at');
```

### `date` và `datetime` {#format}

Chọn tường minh `->date()` (`format: "date"`) hoặc `->datetime()` (`format: "datetime"`).

```php check="DateColumn,date,datetime"
DateColumn::make('delivery_date')->date();
DateColumn::make('placed_at')->datetime();
```

### `label` {#label}

Đặt tiêu đề cột hiển thị trên bảng.

```php check="DateColumn,label"
DateColumn::make('placed_at')->label('Ngày đặt');
```

### `sortable` {#sortable}

Cho phép sắp xếp theo thứ tự thời gian (`Table::defaultSort('placed_at', SortDirection::Desc)`).

```php check="DateColumn,sortable"
DateColumn::make('placed_at')->sortable();
```

### `hideBelow` {#hide-below}

Ẩn cột dưới `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`) hoặc `Breakpoint::Xl` (`1280 px`).

```php check="DateColumn,hideBelow,Breakpoint"
DateColumn::make('placed_at')->hideBelow(Breakpoint::Lg);
```

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/orders?sort=placed_at&dir=desc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- forms/date-picker | DatePicker | Ô chọn ngày lịch `YYYY-MM-DD`.
- forms/date-time-picker | DateTimePicker | Ô chọn ngày giờ RFC 3339 theo múi giờ panel.
:::
