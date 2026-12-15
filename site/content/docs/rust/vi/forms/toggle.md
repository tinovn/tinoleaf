---
title: Toggle
navTitle: Toggle
groupTitle: Trường nhập
description: Công tắc bật tắt kiểu boolean cho cột BoolValue trong Rust, hiển thị hàng ngang nhãn bên trái và công tắc bên phải.
order: 40.4
---

`Toggle` gắn với cột `BoolValue` (`bool` hoặc `Option<bool>`). Bộ hiển thị vẽ `FieldRow` ngang (nhãn và chú thích bên trái, công tắc `Switch` bên phải, trải rộng trọn hàng trong lưới 2 cột) sao cho bấm vào nhãn cũng đổi trạng thái công tắc.

:::showcase field-toggle

## Cách dùng {#cach-dung}

```rust check="Toggle,make,label,hint,default"
Toggle::make(Product::is_visible)
    .label("Hiện trên cửa hàng")
    .hint("Tắt để tạm ẩn món bánh mà không xoá dữ liệu.")
    .default(true)
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo công tắc gắn với cột `bool` hoặc `Option<bool>` (truyền kiểu số hoặc chuỗi sẽ báo lỗi `cargo build`).

```rust check="Toggle,make"
Toggle::make(Product::is_visible)
```

### `default` {#default}

Đặt trạng thái bật/tắt ban đầu (`true` hoặc `false`) trên trang tạo mới.

```rust check="Toggle,make,default"
Toggle::make(Product::is_visible).default(true)
```

### `label`, `hint`, `disabled`, `required`, `placeholder`, `column_span_full` {#common}

Cấu hình nhãn, chú thích phụ bên dưới nhãn, khoá chỉ đọc và cờ trải rộng hàng.

```rust check="Toggle,make,label,hint,disabled,required,placeholder,column_span_full"
Toggle::make(Product::is_visible)
    .label("Mở bán")
    .hint("Áp dụng ngay khi lưu biểu mẫu.")
    .column_span_full()
```

## Kiểm thử {#kiem-thu}

```rust check="patch,acting_as,json,assert_ok"
app.patch("/admin/_records/products/1")
    .acting_as(&admin)
    .json(serde_json::json!({ "is_visible": false }))
    .await
    .assert_ok();
```

:::cards
- tables/toggle-column | ToggleColumn | Cột công tắc chỉ đọc trên bảng danh sách.
- tables/ternary-filter | TernaryFilter | Bộ lọc ba trạng thái Tất cả / Đúng / Sai cho cột boolean.
:::
