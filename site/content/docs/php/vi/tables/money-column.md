---
title: MoneyColumn
navTitle: MoneyColumn
groupTitle: Cột bảng
description: Cột tiền tệ số nguyên trong PHP, mặc định VND (390.000 đ / ₫390,000) và hỗ trợ mọi đồng tiền ISO 4217.
order: 50.3
---

`MoneyColumn::make($column)` đọc cột số nguyên lưu theo đơn vị nhỏ nhất để số tiền luôn chính xác. Với mặc định `VND`, giá trị `390_000` vẽ thành `390.000 đ` ở giao diện tiếng Việt và `₫390,000` ở giao diện tiếng Anh.

:::showcase column-money

## Cách dùng {#cach-dung}

```php check="MoneyColumn,label,sortable,currency,decimals"
$price = MoneyColumn::make('price')->label('Giá')->sortable();

$export = MoneyColumn::make('total')
    ->label('Xuất khẩu')
    ->currency('USD')
    ->decimals(2)
    ->sortable();
```

## Các tuỳ chọn {#tuy-chon}

### `MoneyColumn::make` {#make}

Khởi tạo cột tiền tệ từ tên cột số nguyên (mặc định `currency('VND')`, `0` chữ số lẻ).

```php check="MoneyColumn"
MoneyColumn::make('price');
```

### `currency` {#currency}

Đặt mã tiền tệ ISO 4217 3 chữ hoa (`'VND'`, `'USD'`, `'EUR'`).

```php check="MoneyColumn,currency"
MoneyColumn::make('total')->currency('USD');
```

### `decimals` {#decimals}

Số chữ số lẻ mà đơn vị nhỏ nhất biểu diễn (`2` cho xu USD nên `1599` hiện thành `$15.99` / `15,99 US$`).

```php check="MoneyColumn,currency,decimals"
MoneyColumn::make('total')->currency('USD')->decimals(2);
```

### `label`, `sortable`, `hideBelow` {#common}

Đặt tiêu đề cột, cho phép sắp xếp theo số nguyên gốc và ẩn dưới điểm ngắt màn hình.

```php check="MoneyColumn,label,sortable,hideBelow,Breakpoint"
MoneyColumn::make('price')
    ->label('Giá bán')
    ->sortable()
    ->hideBelow(Breakpoint::Md);
```

### `editable` {#editable}

Bật sửa số tiền trực tiếp trong ô bằng `Popover` có đơn vị tiền tệ, tự động kế thừa `required`, `min`, `max`, `disabledWhen` / `visibleWhen` từ `MoneyInput` tương ứng trong `Resource::form()` và kiểm qua `Resource::rules($record)`.

```php check="MoneyColumn,label,sortable,editable"
MoneyColumn::make('price')
    ->label('Giá bán')
    ->sortable()
    ->editable();
```

### `sum`, `avg`, `min`, `max`, `summarize` {#summaries}

Bật thanh tổng hợp kiểu Excel ở chân bảng (tổng hợp toàn truy vấn đã lọc khi chưa chọn dòng và đổi tức thì theo các dòng được đánh dấu).

```php check="MoneyColumn,SummaryKind,label,sum,avg,summarize,Avg,Min,Max"
MoneyColumn::make('total')
    ->label('Tổng tiền')
    ->sum()
    ->avg();

MoneyColumn::make('price')
    ->label('Giá bán')
    ->summarize([SummaryKind::Avg, SummaryKind::Min, SummaryKind::Max]);
```

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?sort=price&dir=asc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/summaries | Thanh tổng theo lựa chọn | Đối soát Tổng và Trung bình theo bộ lọc hoặc theo các dòng đang tick kiểu Excel.
- tables/inline-editing | Sửa trực tiếp trong ô | Sửa giá nhanh bằng `Popover` có kiểm lỗi `422` tại chỗ.
- forms/money-input | MoneyInput | Ô nhập tiền tệ số nguyên trên biểu mẫu PHP.
- core-concepts/localization-and-money | Tiếng Việt, tiền VND và múi giờ | Quy ước lưu số nguyên tiền tệ trong `schema/v1`.
:::
