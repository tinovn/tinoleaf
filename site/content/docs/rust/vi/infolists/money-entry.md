---
title: MoneyEntry
navTitle: MoneyEntry
groupTitle: Mục xem chi tiết
description: Mục tiền tệ chỉ đọc cho cột IntegerValue trong Rust, mặc định định dạng VND (450.000 đ / ₫450,000) và hỗ trợ tiền tệ ISO 4217 có số lẻ.
order: 55.3
---

`MoneyEntry` gắn với cột số nguyên (`IntegerValue`) lưu giá trị theo đơn vị nhỏ nhất của tiền tệ (đồng đối với `VND`, cent đối với `USD`) để tránh sai số dấu phẩy động. Mặc định hiển thị `VND` không phần lẻ (`450.000 đ` tiếng Việt, `₫450,000` tiếng Anh).

:::showcase entry-money

## Cách dùng {#cach-dung}

```rust check="InfolistSection,MoneyEntry,make,aside,entry,label,currency,decimals"
InfolistSection::make("Giá trị đơn")
    .aside()
    .entry(MoneyEntry::make(Order::total).label("Tổng tiền"))
    .entry(MoneyEntry::make(Order::total).label("Quy đổi USD").currency("USD").decimals(2))
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo mục tiền tệ từ cột số nguyên `IntegerValue`, mặc định tiền tệ `VND` và `0` chữ số thập phân.

```rust check="MoneyEntry,make"
MoneyEntry::make(Order::total)
```

### `label` {#label}

Đặt nhãn hiển thị cho mục tiền tệ.

```rust check="MoneyEntry,make,label"
MoneyEntry::make(Order::total).label("Tổng tiền")
```

### `currency` {#currency}

Chọn mã tiền tệ ISO 4217 (mặc định `"VND"`).

```rust check="MoneyEntry,make,currency"
MoneyEntry::make(Order::total).currency("USD")
```

### `decimals` {#decimals}

Số chữ số phần lẻ của đơn vị nhỏ nhất (ví dụ `2` khi cột lưu số cent: `1850` hiển thị `$18.50`). Mặc định bỏ trống (`0` chữ số cho `VND`).

```rust check="MoneyEntry,make,currency,decimals"
MoneyEntry::make(Order::total).currency("USD").decimals(2)
```

### `column_span_full` {#column-span-full}

Cho mục chiếm trọn một hàng ngang trong section nhiều cột.

```rust check="MoneyEntry,make,column_span_full"
MoneyEntry::make(Order::total).column_span_full()
```

:::cards
- infolists/number-entry | NumberEntry | Mục số kèm hậu tố đơn vị.
- tables/money-column | MoneyColumn | Cột tiền tệ tương ứng trên bảng danh sách.
:::
