---
title: NumberEntry
navTitle: NumberEntry
groupTitle: Mục xem chi tiết
description: Mục số chỉ đọc cho cột NumberValue trong Rust, định dạng phân nhóm hàng nghìn theo ngôn ngữ panel kèm số chữ số thập phân và hậu tố đơn vị.
order: 55.2
---

`NumberEntry` gắn với cột số (`NumberValue`: số nguyên, `f32`, `f64` hoặc `Option`) và định dạng chữ số đều nhau (`tabular-nums`) theo ngôn ngữ của panel (`1.240 món` tiếng Việt, `1,240 items` tiếng Anh). Giá trị `null` hiển thị `—` màu mờ.

:::showcase entry-number

## Cách dùng {#cach-dung}

```rust check="InfolistSection,NumberEntry,make,aside,entry,label,decimals,suffix"
InfolistSection::make("Giá trị đơn")
    .aside()
    .entry(NumberEntry::make(Order::items_count).label("Số món").suffix("món"))
    .entry(NumberEntry::make(Order::items_count).label("Tỷ lệ").decimals(2).suffix("%"))
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo mục số từ cột `NumberValue` trên model `M`. Truyền cột chữ hay boolean sẽ báo lỗi ngay khi chạy `cargo build`.

```rust check="NumberEntry,make"
NumberEntry::make(Order::items_count)
```

### `label` {#label}

Đặt nhãn hiển thị cho mục số.

```rust check="NumberEntry,make,label"
NumberEntry::make(Order::items_count).label("Số món")
```

### `decimals` {#decimals}

Cố định số chữ số hiển thị sau dấu thập phân. Bỏ qua để hiển thị số nguyên không có phần lẻ.

```rust check="NumberEntry,make,decimals"
NumberEntry::make(Order::items_count).decimals(2)
```

### `suffix` {#suffix}

Thêm đơn vị tính phía sau con số (tự chèn khoảng trắng không ngắt dòng giữa số và đơn vị).

```rust check="NumberEntry,make,suffix"
NumberEntry::make(Order::items_count).suffix("món")
```

### `column_span_full` {#column-span-full}

Cho mục chiếm trọn hàng trong section nhiều cột.

```rust check="NumberEntry,make,column_span_full"
NumberEntry::make(Order::items_count).column_span_full()
```

:::cards
- infolists/money-entry | MoneyEntry | Định dạng số tiền lưu bằng đơn vị nhỏ nhất.
- tables/number-column | NumberColumn | Cột số tương ứng trên bảng danh sách.
:::
