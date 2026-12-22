---
title: Textarea
navTitle: Textarea
groupTitle: Trường nhập
description: Ô nhập văn bản nhiều dòng tự trải rộng trọn hàng trong Rust, tích hợp bộ đếm ký tự trực tiếp khi khai báo max_length.
order: 40.2
---

`Textarea` gắn với cột `TextValue` (`String` hoặc `Option<String>`), luôn chiếm trọn chiều ngang của lưới `FormGrid` và tự động bật bộ đếm ký tự trực tiếp ngay khi đặt `.max_length(..)`.

:::showcase field-textarea

## Cách dùng {#cach-dung}

```rust check="Textarea,make,label,rows,max_length,placeholder,hint"
Textarea::make(Product::description)
    .label("Mô tả sản phẩm")
    .placeholder("Nguyên liệu, hương vị và hướng dẫn bảo quản...")
    .hint("Hiển thị ở trang chi tiết món bánh.")
    .rows(4)
    .max_length(10_000)
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo ô văn bản nhiều dòng từ cột `String` hoặc `Option<String>`.

```rust check="Textarea,make"
Textarea::make(Product::description)
```

### `label`, `required`, `disabled` {#state}

Đặt nhãn hiển thị, đánh dấu bắt buộc hoặc khoá chỉ đọc trên biểu mẫu.

```rust check="Textarea,make,label,required,disabled"
Textarea::make(Order::note).label("Ghi chú đơn hàng").required();
Textarea::make(Order::note).disabled();
```

### `hint`, `placeholder`, `column_span_full` {#assist}

Gắn chú thích trợ năng, văn bản gợi ý khi trống và cờ trải rộng cột (mặc định `Textarea` đã trải rộng trọn hàng trong lưới 2 cột).

```rust check="Textarea,make,hint,placeholder,column_span_full"
Textarea::make(Product::description)
    .placeholder("Nhập mô tả...")
    .hint("Tối đa 500 ký tự.")
    .column_span_full()
```

### `rows` {#rows}

Đặt chiều cao ban đầu tính theo số dòng văn bản (mặc định `4` dòng).

```rust check="Textarea,make,rows"
Textarea::make(Product::description).rows(6)
```

### `max_length` và `character_count` {#max-length}

Giới hạn số ký tự Unicode tối đa và tự động hiển thị bộ đếm `{đã gõ} / {tối đa}` theo mã điểm Unicode. Gọi `.character_count(false)` khi muốn ẩn bộ đếm:

```rust check="Textarea,make,max_length,character_count"
Textarea::make(Product::description).max_length(500);
Textarea::make(Order::note).max_length(300).character_count(false);
```

### `default` {#default}

Điền sẵn nội dung mặc định trên trang tạo mới.

```rust check="Textarea,make,default"
Textarea::make(Order::note).default("Giao giờ hành chính.")
```

## Kiểm thử {#kiem-thu}

```rust check="patch,acting_as,json,assert_ok"
app.patch("/admin/_records/products/1")
    .acting_as(&admin)
    .json(serde_json::json!({ "description": "Bánh nướng mới trong ngày." }))
    .await
    .assert_ok();
```

:::cards
- forms/text-input | TextInput | Ô chữ một dòng cho tên, email, SKU và đường dẫn.
- forms/section | Section | Gom `TextInput` và `Textarea` vào thẻ khu chính của biểu mẫu.
:::
