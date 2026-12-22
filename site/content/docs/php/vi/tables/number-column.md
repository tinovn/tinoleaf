---
title: NumberColumn
navTitle: NumberColumn
groupTitle: Cột bảng
description: Cột số căn phải đều chữ số cho cột số trong PHP, định dạng dấu phân cách theo ngôn ngữ panel, có chữ số lẻ và đơn vị.
order: 50.2
---

`NumberColumn::make($column)` đọc cột số nguyên hoặc số thực trên model, căn phải đều chữ số (`tabular-nums`), định dạng dấu nhóm theo ngôn ngữ panel (`1.204` ở `Locale::Vi`, `1,204` ở `Locale::En`) và nối đơn vị sau khoảng trắng không ngắt (`32 cái`).

:::showcase column-number

## Cách dùng {#cach-dung}

```php check="NumberColumn,label,suffix,decimals,sortable,hideBelow,Breakpoint"
$stock = NumberColumn::make('stock')
    ->label('Tồn kho')
    ->suffix('cái')
    ->sortable();

$items = NumberColumn::make('items_count')
    ->label('Số món')
    ->decimals(0)
    ->suffix('món')
    ->hideBelow(Breakpoint::Md);
```

## Các tuỳ chọn {#tuy-chon}

### `NumberColumn::make` {#make}

Khởi tạo cột số từ tên cột số trên model.

```php check="NumberColumn"
NumberColumn::make('stock');
```

### `decimals` {#decimals}

Cố định số chữ số thập phân hiển thị.

```php check="NumberColumn,decimals"
NumberColumn::make('stock')->decimals(2);
```

### `suffix` {#suffix}

Thêm đơn vị đo (`'cái'`, `'món'`, `'kg'`) sau khoảng trắng không ngắt `\u00a0`.

```php check="NumberColumn,suffix"
NumberColumn::make('stock')->suffix('cái');
```

### `label`, `sortable`, `hideBelow` {#common}

Đặt tiêu đề cột, bật sắp xếp số học và ẩn dưới ngưỡng màn hình.

```php check="NumberColumn,label,sortable,hideBelow,Breakpoint"
NumberColumn::make('stock')
    ->label('Tồn kho')
    ->sortable()
    ->hideBelow(Breakpoint::Lg);
```

### `editable` {#editable}

Bật sửa số trực tiếp trong ô bằng `Popover` điều khiển, tự động kế thừa `required`, `min`, `max`, `step`, `disabledWhen` / `visibleWhen` từ `NumberInput` tương ứng trong `Resource::form()` và kiểm qua `Resource::rules($record)`.

```php check="NumberColumn,label,suffix,sortable,editable"
NumberColumn::make('stock')
    ->label('Tồn kho')
    ->suffix('cái')
    ->sortable()
    ->editable();
```

### `sum`, `avg`, `min`, `max`, `summarize` {#summaries}

Hiển thị tổng hợp cột số ở chân bảng và đối soát nhanh theo các dòng được đánh dấu.

```php check="NumberColumn,SummaryKind,label,suffix,sum,avg,summarize,Sum,Max"
NumberColumn::make('stock')
    ->label('Tồn kho')
    ->suffix('cái')
    ->sum()
    ->avg();

NumberColumn::make('items_count')
    ->label('Số món')
    ->summarize([SummaryKind::Sum, SummaryKind::Max]);
```

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?sort=stock&dir=desc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/summaries | Thanh tổng theo lựa chọn | Tổng hợp trên toàn truy vấn đã lọc và đổi tức thì khi đánh dấu dòng.
- tables/inline-editing | Sửa trực tiếp trong ô | Sửa nhanh ô số bằng `Popover` và hợp đồng bảo mật `PATCH /_cell`.
- forms/number-input | NumberInput | Ô nhập số có ngưỡng và đơn vị trên biểu mẫu PHP.
- tables/money-column | MoneyColumn | Cột tiền tệ số nguyên mặc định VND.
:::
