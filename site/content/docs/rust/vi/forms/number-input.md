---
title: NumberInput
navTitle: NumberInput
groupTitle: Trường nhập
description: Ô nhập số nguyên hoặc số thập phân cho cột NumberValue trong Rust, tự động định dạng dấu phân cách theo ngôn ngữ panel, có ngưỡng và đơn vị.
order: 40.5
---

`NumberInput` gắn với mọi cột `NumberValue` (`i8`..`i64`, `u8`..`u64`, `f32`, `f64` và dạng `Option`). Bộ hiển thị dùng dấu phân cách theo ngôn ngữ panel (`1.500,5` tiếng Việt, `1,500.5` tiếng Anh), chặn dấu trừ khi `.min(0)` không âm, và gửi giá trị JSON kiểu số.

:::showcase field-number

## Cách dùng {#cach-dung}

```rust check="NumberInput,make,label,min,max,step,suffix,default"
NumberInput::make(Product::stock)
    .label("Tồn kho")
    .min(0)
    .max(10_000)
    .step(1)
    .suffix("cái")
    .default(0)
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo ô nhập số gắn với cột số nguyên hoặc số thực trên model.

```rust check="NumberInput,make"
NumberInput::make(Product::stock)
```

### `min`, `max` {#bounds}

Đặt cận dưới và cận trên (nhận mọi `NumberLiteral`). Khi `min >= 0`, ô nhập dùng bàn phím số nguyên dương và từ chối dấu `-`.

```rust check="NumberInput,make,min,max"
NumberInput::make(Product::stock).min(0).max(10_000)
```

### `step` {#step}

Đặt bước nhảy số học (ví dụ `1` cho số lượng nguyên, `0.5` cho khối lượng lẻ).

```rust check="NumberInput,make,step"
NumberInput::make(Product::stock).step(1)
```

### `suffix` {#suffix}

Hiển thị đơn vị đo lường (`"cái"`, `"kg"`, `"%"`) bên phải ô nhập.

```rust check="NumberInput,make,suffix"
NumberInput::make(Product::stock).suffix("cái")
```

### `default` {#default}

Điền sẵn số khởi tạo trên biểu mẫu tạo mới.

```rust check="NumberInput,make,default"
NumberInput::make(Product::stock).default(0)
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Đầy đủ các phương thức chung của trường biểu mẫu Tinoleaf.

```rust check="NumberInput,make,label,required,disabled,hint,placeholder,column_span_full"
NumberInput::make(Product::stock)
    .label("Tồn kho hiện tại")
    .hint("Dưới 10 cái sẽ báo sắp hết hàng trên trang tổng quan.")
    .required()
```

## Kiểm thử {#kiem-thu}

```rust check="post,acting_as,json,assert_status"
let negative = app
    .post("/admin/_records/products")
    .acting_as(&admin)
    .json(serde_json::json!({ "name": "Bánh", "sku": "BK-0999", "price": 50_000, "stock": -1, "category_id": 1 }))
    .await;
negative.assert_status(422);
```

:::cards
- forms/money-input | MoneyInput | Ô nhập tiền tệ số nguyên mặc định VND.
- tables/number-column | NumberColumn | Cột số căn phải đều chữ số trên bảng danh sách.
:::
