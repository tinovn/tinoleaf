---
title: MoneyInput
navTitle: MoneyInput
groupTitle: Trường nhập
description: Ô nhập tiền tệ số nguyên an toàn với bộ gõ cho cột IntegerValue trong Rust, mặc định VND (min 0) và hỗ trợ mọi mã tiền tệ ISO 4217.
order: 40.6
---

`MoneyInput` chỉ chấp nhận cột `IntegerValue` (`i16`, `i32`, `i64`, `u16`, `u32` và dạng `Option`) để tiền tệ luôn trao đổi dưới dạng **số nguyên theo đơn vị nhỏ nhất**—không bao giờ làm tròn số thực dấu phẩy động. Mặc định là `currency("VND")`, `decimals(0)` và `min(0)`, vẽ bằng `MoneyInput` chuyên biệt của Tino Design System v2 (tách nhóm hàng nghìn trực tiếp, an toàn với bộ gõ tiếng Việt).

:::showcase field-money

## Cách dùng {#cach-dung}

```rust check="MoneyInput,make,label,required,currency,decimals,min,max,default"
let vnd_price = MoneyInput::make(Product::price)
    .label("Giá bán")
    .min(0)
    .max(500_000_000)
    .required();

let usd_price = MoneyInput::make(Order::total)
    .label("Giá xuất khẩu")
    .currency("USD")
    .decimals(2)
    .default(1999);
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo ô tiền tệ từ cột số nguyên trên model (mặc định `VND`, `0` chữ số lẻ, `min(0)`). Gắn lên cột `f64` hoặc `String` sẽ báo lỗi biên dịch ngay.

```rust check="MoneyInput,make"
MoneyInput::make(Product::price)
```

### `currency` {#currency}

Đặt mã tiền tệ ISO 4217 3 chữ hoa (ví dụ `"VND"`, `"USD"`, `"EUR"`).

```rust check="MoneyInput,make,currency"
MoneyInput::make(Order::total).currency("USD")
```

### `decimals` {#decimals}

Số chữ số thập phân mà đơn vị nguyên biểu diễn (`0` cho VND/JPY; `2` khi lưu xu USD nên `1999` hiện thành `19,99` / `19.99`).

```rust check="MoneyInput,make,currency,decimals"
MoneyInput::make(Order::total).currency("USD").decimals(2)
```

### `min`, `max` {#bounds}

Đặt ngưỡng số tiền tối thiểu và tối đa theo đơn vị nhỏ nhất. Mặc định `MoneyInput` đã đặt `min(0)`; nếu nghiệp vụ hoàn tiền cần nhận số âm, gọi `.min(-100_000_000)`.

```rust check="MoneyInput,make,min,max"
MoneyInput::make(Product::price).min(0).max(100_000_000)
```

### `default` {#default}

Điền sẵn số tiền nguyên mặc định trên biểu mẫu tạo mới.

```rust check="MoneyInput,make,default"
MoneyInput::make(Product::price).default(45_000)
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Đầy đủ các phương thức chung của trường biểu mẫu Tinoleaf.

```rust check="MoneyInput,make,label,required,disabled,hint,placeholder,column_span_full"
MoneyInput::make(Product::price)
    .label("Giá niêm yết")
    .hint("Tính bằng đồng, đã gồm VAT.")
    .required()
```

## Kiểm thử {#kiem-thu}

```rust check="post,acting_as,json,assert_status"
let negative = app
    .post("/admin/_records/products")
    .acting_as(&admin)
    .json(serde_json::json!({ "name": "Bánh", "sku": "BK-0999", "price": -1, "category_id": 1 }))
    .await;
negative.assert_status(422);
```

:::cards
- tables/money-column | MoneyColumn | Cột hiển thị tiền tệ `390.000 đ` / `₫390,000` trên bảng.
- core-concepts/localization-and-money | Tiếng Việt, tiền VND và múi giờ | Quy ước lưu số nguyên đơn vị nhỏ nhất trong `schema/v1`.
:::
