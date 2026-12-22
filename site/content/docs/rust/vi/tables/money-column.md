---
title: MoneyColumn
navTitle: MoneyColumn
groupTitle: Cột bảng
description: Cột tiền tệ số nguyên cho cột IntegerValue trong Rust, mặc định VND (390.000 đ / ₫390,000) và hỗ trợ mọi đồng tiền ISO 4217.
order: 50.3
---

`MoneyColumn` chỉ nhận cột `IntegerValue` để số tiền trên bảng luôn chính xác tuyệt đối theo đơn vị nhỏ nhất. Với mặc định `VND`, giá trị `390_000` vẽ thành `390.000 đ` ở giao diện tiếng Việt và `₫390,000` ở giao diện tiếng Anh.

:::showcase column-money

## Cách dùng {#cach-dung}

```rust check="MoneyColumn,make,label,sortable,currency,decimals"
let price = MoneyColumn::make(Product::price).label("Giá").sortable();

let export = MoneyColumn::make(Order::total)
    .label("Xuất khẩu")
    .currency("USD")
    .decimals(2)
    .sortable();
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo cột tiền tệ từ cột số nguyên trên model (mặc định `currency("VND")`, `decimals(0)`).

```rust check="MoneyColumn,make"
MoneyColumn::make(Product::price)
```

### `currency` {#currency}

Đổi mã tiền tệ ISO 4217 3 chữ hoa (`"VND"`, `"USD"`, `"EUR"`).

```rust check="MoneyColumn,make,currency"
MoneyColumn::make(Order::total).currency("USD")
```

### `decimals` {#decimals}

Số chữ số lẻ mà đơn vị nhỏ nhất biểu diễn (`2` cho xu USD nên `1599` hiện thành `$15.99` / `15,99 US$`).

```rust check="MoneyColumn,make,currency,decimals"
MoneyColumn::make(Order::total).currency("USD").decimals(2)
```

### `label`, `sortable`, `hide_below` {#common}

Đặt tiêu đề cột, cho phép sắp xếp theo giá trị số nguyên gốc và ẩn dưới ngưỡng màn hình.

```rust check="MoneyColumn,Breakpoint,make,label,sortable,hide_below"
MoneyColumn::make(Product::price)
    .label("Giá bán")
    .sortable()
    .hide_below(Breakpoint::Md)
```

### `editable` {#editable}

Bật sửa số tiền trực tiếp trong ô bằng `Popover` có đơn vị tiền tệ, tự động kế thừa `required`, `min`, `max`, `disabled_when` / `visible_when` từ `MoneyInput` tương ứng trong `Resource::form()` và kiểm qua `Resource::UpdateInput`.

```rust check="MoneyColumn,make,label,sortable,editable"
MoneyColumn::make(Product::price)
    .label("Giá bán")
    .sortable()
    .editable()
```

### `sum`, `avg`, `min`, `max`, `summarize` {#summaries}

Bật thanh tổng hợp kiểu Excel ở chân bảng (tổng hợp toàn truy vấn đã lọc khi chưa chọn dòng và đổi tức thì theo các dòng được đánh dấu).

```rust check="MoneyColumn,SummaryKind,make,label,sum,avg,min,max,summarize"
MoneyColumn::make(Order::total)
    .label("Tổng tiền")
    .sum()
    .avg();

MoneyColumn::make(Product::price)
    .label("Giá bán")
    .summarize([SummaryKind::Avg, SummaryKind::Min, SummaryKind::Max]);
```

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
let rows = app.get("/admin/_rows/products?sort=price&dir=asc").acting_as(&admin).await;
rows.assert_ok();
```

:::cards
- tables/summaries | Thanh tổng theo lựa chọn | Đối soát Tổng và Trung bình theo bộ lọc hoặc theo các dòng đang tick kiểu Excel.
- tables/inline-editing | Sửa trực tiếp trong ô | Sửa giá nhanh bằng `Popover` có kiểm lỗi `422` tại chỗ.
- forms/money-input | MoneyInput | Ô nhập tiền tệ số nguyên trên biểu mẫu.
- core-concepts/localization-and-money | Tiếng Việt, tiền VND và múi giờ | Quy ước lưu số nguyên tiền tệ trong `schema/v1`.
:::
