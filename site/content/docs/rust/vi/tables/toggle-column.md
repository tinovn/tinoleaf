---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Cột bảng
description: Cột công tắc chỉ đọc căn giữa cho cột BoolValue trong Rust, gắn nhãn trợ năng Có/Không rõ ràng.
order: 50.5
---

`ToggleColumn` gắn với cột `BoolValue` (`bool` hoặc `Option<bool>`) và vẽ một công tắc `Switch` ở chế độ chỉ đọc căn giữa cột, kèm nhãn trợ năng `"<Tên cột>: Có"` hoặc `"<Tên cột>: Không"` (việc chỉnh sửa thực hiện ở biểu mẫu sửa bản ghi để luôn đi qua kiểm quyền và luật `UpdateInput`).

:::showcase column-toggle

## Cách dùng {#cach-dung}

```rust check="ToggleColumn,make,label,sortable"
ToggleColumn::make(Product::is_visible)
    .label("Hiện")
    .sortable()
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo cột công tắc chỉ đọc từ cột `bool` hoặc `Option<bool>`.

```rust check="ToggleColumn,make"
ToggleColumn::make(Product::is_visible)
```

### `label` {#label}

Đặt tiêu đề cột trên đầu bảng và tiền tố nhãn trợ năng trên từng dòng.

```rust check="ToggleColumn,make,label"
ToggleColumn::make(Product::is_visible).label("Hiện")
```

### `sortable` {#sortable}

Cho phép sắp xếp tăng/giảm theo giá trị boolean.

```rust check="ToggleColumn,make,sortable"
ToggleColumn::make(Product::is_visible).sortable()
```

### `hide_below` {#hide-below}

Ẩn cột dưới `Breakpoint::Md` (`768 px`) hoặc `Breakpoint::Lg` (`1024 px`).

```rust check="ToggleColumn,Breakpoint,make,hide_below"
ToggleColumn::make(Product::is_visible).hide_below(Breakpoint::Md)
```

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
app.get("/admin/_rows/products?filter[is_visible]=true")
    .acting_as(&admin)
    .await
    .assert_ok();
```

:::cards
- forms/toggle | Toggle | Công tắc chỉnh sửa trạng thái trên biểu mẫu.
- tables/ternary-filter | TernaryFilter | Bộ lọc ba trạng thái cho cột boolean.
:::
