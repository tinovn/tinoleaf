---
title: TextInput
navTitle: TextInput
groupTitle: Trường nhập
description: Ô nhập chữ một dòng có kiểm kiểu cho cột TextValue trong Rust, hỗ trợ email, số điện thoại, URL, chữ đơn cách, giới hạn ký tự và hậu tố đơn vị.
order: 40.1
---

`TextInput` gắn với bất kỳ cột `Column<M, T>` nào thoả `TextValue` (`String` hoặc `Option<String>`). Trên trình duyệt, bộ hiển thị vẽ điều khiển `TextInput` của Tino Design System v2; chuỗi rỗng khi gửi sẽ tự chuyển thành `null` để máy chủ kiểm tra `required` hoặc áp giá trị mặc định.

:::showcase field-text

## Cách dùng {#cach-dung}

```rust check="Form,Section,TextInput,make,label,required,max_length,mono,placeholder,hint"
Form::new().section(
    Section::make("Thông tin cơ bản")
        .field(
            TextInput::make(Product::name)
                .label("Tên sản phẩm")
                .placeholder("Nhập tên bánh")
                .required()
                .max_length(160),
        )
        .field(
            TextInput::make(Product::sku)
                .label("SKU")
                .mono()
                .hint("Mã viết hoa không khoảng trắng, tối đa 40 ký tự.")
                .required()
                .max_length(40),
        ),
)
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo ô chữ gắn với cột model kiểu `String` hoặc `Option<String>`; nhãn mặc định tự suy ra từ tên cột nếu chưa đặt `.label(..)`.

```rust check="TextInput,make"
TextInput::make(Product::name)
```

### `label` {#label}

Đặt nhãn hiển thị phía trên ô nhập và dùng làm nhãn trợ năng (`aria-label`).

```rust check="TextInput,make,label"
TextInput::make(Product::name).label("Tên sản phẩm")
```

### `required` {#required}

Đánh dấu trường bắt buộc trên giao diện (`aria-required="true"`). Quy tắc bắt buộc phía máy chủ khai báo tương ứng trên `CreateInput`.

```rust check="TextInput,make,required"
TextInput::make(Product::name).required()
```

### `disabled` {#disabled}

Khoá không cho người dùng sửa trên biểu mẫu. Để chống gán hàng loạt phía máy chủ, đồng thời bỏ trường đó khỏi `UpdateInput`.

```rust check="TextInput,make,disabled"
TextInput::make(Product::sku).disabled()
```

### `hint` {#hint}

Hiển thị dòng hướng dẫn ngắn bên dưới ô nhập, nối tự động qua `aria-describedby`.

```rust check="TextInput,make,hint"
TextInput::make(Product::sku).hint("Định dạng BK-XXXX, không đổi sau khi mở bán.")
```

### `placeholder` {#placeholder}

Đặt chữ gợi ý mờ khi ô đang trống.

```rust check="TextInput,make,placeholder"
TextInput::make(Product::name).placeholder("Ví dụ: Bánh kem dâu 20 cm")
```

### `column_span_full` {#column-span-full}

Cho trường chiếm trọn cả hai cột bên trong lưới `FormGrid` của khu biểu mẫu.

```rust check="TextInput,make,column_span_full"
TextInput::make(Product::name).column_span_full()
```

### `email`, `tel`, `url` {#input-modes}

Đổi kiểu bàn phím và kiểm tra định dạng trình duyệt sang `type="email"`, `type="tel"` hoặc `type="url"` (trường `url` tự động trải rộng trọn hàng).

```rust check="TextInput,make,email,tel,url"
let email = TextInput::make(Customer::email).email();
let phone = TextInput::make(Customer::phone).tel();
let website = TextInput::make(Customer::website).url();
```

### `max_length` và `character_count` {#max-length}

Giới hạn số ký tự Unicode tối đa (kết hợp cùng `max_length` trong `#[validate(..)]` ở máy chủ) và tự động hiển thị bộ đếm trực tiếp `{đã gõ} / {tối đa}` ở góc trên bên phải trường (chuyển màu cảnh báo khi vượt ngưỡng mà không cắt cụt chuỗi vừa dán để người dùng tiện biên tập lại). Gọi `.character_count(false)` nếu muốn ẩn bộ đếm trên giao diện:

```rust check="TextInput,make,max_length,character_count"
TextInput::make(Product::name).max_length(120);
TextInput::make(Product::sku).max_length(40).character_count(false);
```

### `mono` {#mono}

Dùng phông chữ đơn cách (`JetBrains Mono`) cho mã SKU, mã vận đơn hoặc slug.

```rust check="TextInput,make,mono"
TextInput::make(Product::sku).mono()
```

### `suffix` {#suffix}

Hiển thị đơn vị hoặc hậu tố cố định ở mép phải bên trong ô nhập.

```rust check="TextInput,make,suffix"
TextInput::make(Category::slug).suffix(".vn")
```

### `default` {#default}

Điền sẵn giá trị khởi tạo trên biểu mẫu tạo mới `{path}/{slug}/create`.

```rust check="TextInput,make,default"
TextInput::make(Product::sku).default("BK-")
```

## Kiểm thử {#kiem-thu}

Kiểm tra trường xuất hiện đúng trong `_schema` và lỗi `422` trả về khi vi phạm quy tắc `CreateInput`:

```rust check="get,post,acting_as,json,assert_ok,assert_status"
let schema = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
schema.assert_ok();

let invalid = app
    .post("/admin/_records/products")
    .acting_as(&admin)
    .json(serde_json::json!({ "name": "", "sku": "BK-0142" }))
    .await;
invalid.assert_status(422);
```

:::cards
- forms/textarea | Textarea | Ô nhập văn bản nhiều dòng kèm bộ đếm ký tự.
- forms/validation | Kiểm tra dữ liệu | Khai báo `required`, `max_length` và `unique` trên `CreateInput` / `UpdateInput`.
:::
