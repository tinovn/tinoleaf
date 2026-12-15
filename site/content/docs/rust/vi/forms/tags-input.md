---
title: TagsInput
navTitle: TagsInput
groupTitle: Trường nhập
description: Ô nhập thẻ tự do trong Rust kèm dải chip gợi ý ChipSelect, an toàn bộ gõ tiếng Việt IME và giới hạn số lượng/độ dài thẻ.
order: 40.84
---

`TagsInput` lưu danh sách chuỗi tự do trên cột JSON (`Json<Vec<String>>` hoặc `Vec<String>`). Người dùng có thể bấm chọn nhanh từ dải chip gợi ý (`ChipSelect`) hoặc gõ thêm thẻ mới rồi nhấn `Enter` hay dấu phẩy `,` (chặn chốt sớm khi bộ gõ tiếng Việt IME đang tổ hợp dấu), nhấn `Backspace` để gỡ thẻ cuối.

:::showcase field-tags

## Cách dùng {#cach-dung}

```rust check="TagsInput,make,label,suggestions,max_items,max_tag_length,default"
let options = TagsInput::make(Product::options)
    .label("Tuỳ chọn kèm theo")
    .suggestions(["Ghi chữ", "Nến", "Hộp quà", "Giao nhanh"])
    .max_items(6)
    .max_tag_length(32)
    .default(["Ghi chữ", "Nến"]);
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo ô nhập thẻ gắn với cột thoả `StringListValue` (`Vec<String>`, `Option<Vec<String>>`, `Json<Vec<String>>`, `Option<Json<Vec<String>>>`). Truyền cột số nguyên hoặc chuỗi đơn sẽ bị chặn ngay lúc biên dịch.

```rust check="TagsInput,make"
TagsInput::make(Product::options)
```

### `suggestions` {#suggestions}

Khai báo các gợi ý hiển thị thành dải chip `ChipSelect` ngay bên dưới ô nhập để bật/tắt nhanh mà vẫn giữ nguyên các thẻ tự gõ.

```rust check="TagsInput,make,suggestions"
TagsInput::make(Product::options).suggestions(["Ghi chữ", "Nến", "Hộp quà", "Giao nhanh"])
```

### `max_items` và `max_tag_length` {#bounds}

Giới hạn tối đa số thẻ (`1..=100`) và số ký tự Unicode tối đa của từng thẻ (`>= 1`). Giữ đồng bộ với luật kiểm tra `#[validate(max_items = .., each(..))]` trên struct input.

```rust check="TagsInput,make,max_items,max_tag_length"
TagsInput::make(Product::options).max_items(6).max_tag_length(32)
```

### `default` {#default}

Đặt danh sách thẻ khởi tạo trên trang tạo mới.

```rust check="TagsInput,make,default"
TagsInput::make(Product::options).default(["Ghi chữ", "Nến"])
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu Tinoleaf (`TagsInput` tự động chiếm trọn hàng trong form hai cột).

```rust check="TagsInput,make,label,required,disabled,hint,placeholder,column_span_full"
TagsInput::make(Product::options)
    .label("Tuỳ chọn kèm theo")
    .placeholder("Nhập tuỳ chọn rồi nhấn Enter")
    .hint("Tối đa 6 thẻ, mỗi thẻ không quá 32 ký tự.")
    .required()
    .column_span_full()
```

## Kiểm thử {#kiem-thu}

Kiểm tra ràng buộc `max_items` và `max_tag_length` bằng hàm kiểm mảng dùng chung:

```rust check="validate_string_list"
tinoleaf::value::validate_string_list(&["Ghi chữ".into(), "Đá khô".into()], None, Some(6), Some(32))?;
```

:::cards
- forms/multi-select | MultiSelect | Khi giá trị phải nằm trong danh sách cố định hoặc bảng quan hệ.
- forms/validation | Kiểm tra dữ liệu | Đồng bộ luật kiểm tra mảng với `#[laravel::input]` trên máy chủ.
:::
