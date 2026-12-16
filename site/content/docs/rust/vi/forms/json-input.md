---
title: JsonInput & JsonEntry
navTitle: JsonInput & JsonEntry
groupTitle: Trường nhập
description: Trường nhập liệu JsonInput trên biểu mẫu và mục xem chỉ đọc JsonEntry trên infolist trong Rust, hỗ trợ kiểm tra cú pháp theo ngôn ngữ panel, giới hạn 65536 byte và định dạng 2 dấu cách.
order: 40.86
---

`JsonInput` cho phép nhập và chỉnh sửa dữ liệu JSON trong biểu mẫu tạo/sửa, còn `JsonEntry` hiển thị dữ liệu JSON chỉ đọc trên trang xem chi tiết (infolist). Cả hai làm việc thống nhất trên SQLite, PostgreSQL và MySQL / MariaDB.

## Dùng trên biểu mẫu (`JsonInput`) {#json-input}

{{snippet:product-json-input}}

## Dùng trên infolist (`JsonEntry`) {#json-entry}

{{snippet:product-json-entry}}

## Kiểu cột hỗ trợ {#kieu-cot-ho-tro}

Cả `JsonInput::make(col)` lẫn `JsonEntry::make(col)` đều kiểm kiểu cột lúc biên dịch qua trait `JsonValue`:

- `serde_json::Value` và `Option<serde_json::Value>`
- `String` và `Option<String>`
- `laravel::db::Json<T>` và `Option<laravel::db::Json<T>>` (khi `T: Serialize + DeserializeOwned`)

Trong hộp thoại action không gắn model (ví dụ `Action::with_input`), dùng `JsonInput::make_untyped("payload")`.

## Các tuỳ chọn {#tuy-chon}

### `rows` {#rows}

Đặt số dòng hiển thị của vùng soạn thảo JSON (`4..=30`; `Panel::check` dừng khởi động nếu ngoài khoảng này).

```rust check="JsonInput,make,label,rows"
JsonInput::make(Product::specs)
    .label("Thuộc tính kỹ thuật")
    .rows(8)
```

### `default` {#default}

Đặt chuỗi JSON mặc định khi tạo bản ghi mới (`Panel::check` kiểm tra cú pháp ngay lúc khởi động và dừng nếu chuỗi không hợp lệ).

```rust check="JsonInput,make,default"
JsonInput::make(Product::specs).default("{}")
```

### `placeholder` trên `JsonEntry` {#placeholder}

Hiển thị chữ giữ chỗ khi giá trị cột là `null` trên trang xem chi tiết.

```rust check="JsonEntry,make,label,placeholder"
JsonEntry::make(Product::specs)
    .label("Thuộc tính kỹ thuật")
    .placeholder("Chưa khai báo")
```

## Kiểm tra cú pháp, giới hạn và định dạng {#kiem-tra-va-dinh-dang}

- **Đọc ra (`_records/{resource}/{key}` và `_infolist/{resource}/{key}`):** máy chủ trả chuỗi JSON đã định dạng thụt lề 2 dấu cách; giá trị `null` vẫn trả `null`.
- **Chuỗi rỗng khi lưu:** gửi chuỗi rỗng `""` (hoặc chỉ có khoảng trắng) được xem là trống (`null`), áp quy tắc `required` trên `CreateInput`/`UpdateInput` nếu khai báo.
- **Sai cú pháp JSON:** trả `422` ngay ở khoá của trường, theo `panel.locale` (`"Nội dung JSON không hợp lệ ở dòng X, cột Y."` khi tiếng Việt, `"Invalid JSON at line X, column Y."` khi tiếng Anh).
- **Giới hạn kích thước:** tối đa `65536` byte; vượt quá trả `422` (`"Nội dung JSON tối đa 65536 byte."`).
- **Lưu gọn:** trước khi chuyển qua `CreateInput` / `UpdateInput`, máy chủ phân tích và chuẩn hoá thành JSON gọn (không giữ khoảng trắng thừa của người nhập).

## Kiểm thử {#kiem-thu}

```rust check="post_json,acting_as,assert_status"
app.post_json(
    "/admin/_records/products",
    serde_json::json!({ "name": "Bánh", "specs": "{bad" }),
)
.acting_as(&admin)
.await
.assert_status(422);
```

:::cards
- forms/fields | Các loại trường | Xem bảng đủ mười lăm builder trường, ẩn hiện `visible_when` và khoá trường `disabled_when`.
- forms/repeater | Repeater | Dựng danh sách lặp 2 tầng lưu trong cột JSON và xem lại bằng `JsonEntry`.
- infolists | Infolist | Tổ chức trang xem chi tiết chỉ đọc với tám loại mục hiển thị.
:::
