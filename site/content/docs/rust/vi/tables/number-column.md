---
title: NumberColumn
navTitle: NumberColumn
groupTitle: Cột bảng
description: Cột số căn phải đều chữ số cho cột NumberValue trong Rust, tự động định dạng dấu phân cách theo ngôn ngữ panel, có chữ số lẻ và đơn vị.
order: 50.2
---

`NumberColumn` gắn với cột `NumberValue`, tự căn phải bằng kiểu số đều rộng (`tabular-nums`), định dạng dấu nhóm theo ngôn ngữ panel (`1.204` tiếng Việt, `1,204` tiếng Anh) và nối hậu tố sau khoảng trắng không ngắt (`32 cái`).

:::showcase column-number

## Cách dùng {#cach-dung}

```rust check="NumberColumn,Breakpoint,make,label,suffix,decimals,sortable,hide_below"
let stock = NumberColumn::make(Product::stock)
    .label("Tồn kho")
    .suffix("cái")
    .sortable();

let items = NumberColumn::make(Order::items_count)
    .label("Số món")
    .decimals(0)
    .suffix("món")
    .hide_below(Breakpoint::Md);
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo cột số từ cột `NumberValue` trên model.

```rust check="NumberColumn,make"
NumberColumn::make(Product::stock)
```

### `decimals` {#decimals}

Cố định số chữ số thập phân hiển thị sau dấu phẩy.

```rust check="NumberColumn,make,decimals"
NumberColumn::make(Product::stock).decimals(2)
```

### `suffix` {#suffix}

Thêm đơn vị đo (`"cái"`, `"món"`, `"kg"`) sau một khoảng trắng không ngắt `\u00a0`.

```rust check="NumberColumn,make,suffix"
NumberColumn::make(Product::stock).suffix("cái")
```

### `label`, `sortable`, `hide_below` {#common}

Đặt tiêu đề cột, bật sắp xếp theo cột số và ẩn trên màn hình hẹp.

```rust check="NumberColumn,Breakpoint,make,label,sortable,hide_below"
NumberColumn::make(Product::stock)
    .label("Tồn kho")
    .sortable()
    .hide_below(Breakpoint::Lg)
```

### `editable` {#editable}

Bật sửa số trực tiếp trong ô bằng `Popover` điều khiển, tự động kế thừa `required`, `min`, `max`, `step`, `disabled_when` / `visible_when` từ `NumberInput` tương ứng trong `Resource::form()` và kiểm qua `Resource::UpdateInput`.

```rust check="NumberColumn,make,label,suffix,sortable,editable"
NumberColumn::make(Product::stock)
    .label("Tồn kho")
    .suffix("cái")
    .sortable()
    .editable()
```

### `sum`, `avg`, `min`, `max`, `summarize` {#summaries}

Hiển thị tổng hợp cột số ở chân bảng và đối soát nhanh theo các dòng được đánh dấu.

```rust check="NumberColumn,SummaryKind,make,label,suffix,sum,avg,summarize"
NumberColumn::make(Product::stock)
    .label("Tồn kho")
    .suffix("cái")
    .sum()
    .avg();

NumberColumn::make(Order::items_count)
    .label("Số món")
    .summarize([SummaryKind::Sum, SummaryKind::Max]);
```

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
app.get("/admin/_rows/products?sort=stock&dir=desc")
    .acting_as(&admin)
    .await
    .assert_ok();
```

:::cards
- tables/summaries | Thanh tổng theo lựa chọn | Tổng hợp trên toàn truy vấn đã lọc và đổi tức thì khi đánh dấu dòng.
- tables/inline-editing | Sửa trực tiếp trong ô | Sửa nhanh ô số bằng `Popover` và hợp đồng bảo mật `PATCH /_cell`.
- forms/number-input | NumberInput | Ô nhập số có ngưỡng và đơn vị trên biểu mẫu.
- tables/money-column | MoneyColumn | Cột tiền tệ số nguyên mặc định VND.
:::
