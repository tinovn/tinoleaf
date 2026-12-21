---
title: MoneyEntry
navTitle: MoneyEntry
groupTitle: Mục xem chi tiết
description: Mục tiền tệ chỉ đọc cho cột số nguyên trong PHP, mặc định định dạng VND (450.000 đ / ₫450,000) và hỗ trợ tiền tệ ISO 4217 có số lẻ.
order: 55.3
---

`MoneyEntry::make($column)` đọc cột số nguyên lưu giá trị theo đơn vị nhỏ nhất của tiền tệ (đồng đối với `VND`, cent đối với `USD`) để tránh sai số dấu phẩy động. Mặc định hiển thị `VND` không phần lẻ (`450.000 đ` tiếng Việt, `₫450,000` tiếng Anh).

:::showcase entry-money

## Cách dùng {#cach-dung}

```php check="InfolistSection,MoneyEntry,aside,entry,label,currency,decimals"
InfolistSection::make('Giá trị đơn')
    ->aside()
    ->entry(MoneyEntry::make('total')->label('Tổng tiền'))
    ->entry(MoneyEntry::make('total')->label('Quy đổi USD')->currency('USD')->decimals(2));
```

## Các tuỳ chọn {#tuy-chon}

### `MoneyEntry::make` {#make}

Khởi tạo mục tiền tệ từ tên cột số nguyên, mặc định tiền tệ `'VND'` và `0` chữ số thập phân.

```php check="MoneyEntry"
MoneyEntry::make('total');
```

### `label` {#label}

Đặt nhãn hiển thị cho mục tiền tệ.

```php check="MoneyEntry,label"
MoneyEntry::make('total')->label('Tổng tiền');
```

### `currency` {#currency}

Chọn mã tiền tệ ISO 4217 (mặc định `'VND'`).

```php check="MoneyEntry,currency"
MoneyEntry::make('total')->currency('USD');
```

### `decimals` {#decimals}

Số chữ số phần lẻ của đơn vị nhỏ nhất (ví dụ `2` khi cột lưu số cent). Mặc định bỏ trống (`0` chữ số cho `VND`).

```php check="MoneyEntry,currency,decimals"
MoneyEntry::make('total')->currency('USD')->decimals(2);
```

### `columnSpanFull` {#column-span-full}

Cho mục chiếm trọn một hàng ngang trong section nhiều cột.

```php check="MoneyEntry,columnSpanFull"
MoneyEntry::make('total')->columnSpanFull();
```

:::cards
- infolists/number-entry | NumberEntry | Mục số kèm hậu tố đơn vị.
- tables/money-column | MoneyColumn | Cột tiền tệ tương ứng trên bảng danh sách PHP.
:::
