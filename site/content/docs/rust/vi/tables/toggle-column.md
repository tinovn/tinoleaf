---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Cột bảng
description: Cột công tắc căn giữa, chỉ đọc trừ khi bật sửa, cho cột BoolValue trong Rust, gắn nhãn trợ năng Có/Không rõ ràng.
order: 50.5
---

`ToggleColumn` gắn với cột `BoolValue` (`bool` hoặc `Option<bool>`) và vẽ một công tắc `Switch` ở chế độ chỉ đọc căn giữa cột, kèm nhãn trợ năng `"<Tên cột>: Có"` hoặc `"<Tên cột>: Không"`. Gọi `.editable()` thì người dùng bấm được công tắc ngay trên bảng.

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

Ẩn cột dưới `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`) hoặc `Breakpoint::Xl` (`1280 px`).

```rust check="ToggleColumn,Breakpoint,make,hide_below"
ToggleColumn::make(Product::is_visible).hide_below(Breakpoint::Md)
```

### `editable` {#editable}

Cho người dùng bấm công tắc ngay trên bảng. Giá trị được lưu liền qua cùng yêu cầu `_cell` và cùng các bước kiểm như [sửa trực tiếp trong ô](tables/inline-editing), không mở hộp thoại.

```rust check="ToggleColumn,make,editable"
ToggleColumn::make(Product::is_visible).editable()
```

- Form phải có trường `Toggle` cùng tên; loại trường khác thì ứng dụng không khởi động.
- Trong lúc lưu, công tắc bị khoá. Máy chủ từ chối thì công tắc về trạng thái cũ và có thông báo nêu lý do.
- Dòng người dùng không được sửa, và dòng bị `disabled_when` hoặc `visible_when` của form khoá trường đó, vẫn là công tắc chỉ xem.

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
