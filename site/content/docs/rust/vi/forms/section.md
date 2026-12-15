---
title: Section
navTitle: Section
groupTitle: Bố cục
description: Thẻ gom nhóm các trường biểu mẫu trong Rust, hỗ trợ tiêu đề, dòng mô tả phụ và bố cục hai cột chính / phụ (.aside()).
order: 40.9
---

`Section` gom các trường nhập liệu liên quan vào chung một thẻ `Card` (bên trong tự chia lưới `FormGrid` 2 cột trên màn hình từ `768 px`). Khi kết hợp `Form::new().columns(2)` với các khu đánh dấu `.aside()`, bộ hiển thị xếp cột chính rộng bên trái và cột phụ hẹp bên phải giống như biểu mẫu sản phẩm của Shop.

:::showcase layout-section

## Cách dùng {#cach-dung}

{{snippet:product-form}}

## Các tuỳ chọn {#tuy-chon}

### `Section::make` {#make}

Khởi tạo một thẻ khu vực có tiêu đề rõ ràng.

```rust check="Section,make"
Section::make("Thông tin sản phẩm")
```

### `Section::untitled` {#untitled}

Tạo khu vực không có tiêu đề đầu thẻ (tương đương khi bạn gọi thẳng `Form::new().field(..)`).

```rust check="Section,untitled"
Section::untitled()
```

### `description` {#description}

Thêm dòng giải thích ngắn ngay bên dưới tiêu đề của thẻ `Section`.

```rust check="Section,make,description"
Section::make("Thông tin sản phẩm")
    .description("Tên, mã SKU và mô tả hiển thị trên cửa hàng.")
```

### `aside` {#aside}

Đưa thẻ `Section` sang cột phụ bên phải khi biểu mẫu bật `.columns(2)`.

```rust check="Section,make,aside"
Section::make("Giá & tồn kho").aside()
```

### `field` {#field}

Thêm một trường nhập liệu vào cuối `Section` theo đúng thứ tự xuất hiện.

```rust check="Section,make,field,TextInput"
Section::make("Thông tin").field(TextInput::make(Product::name))
```

### `Form::columns` và `Form::section` {#form-columns}

`Form::columns` nhận `1` (mặc định) hoặc `2` (`Panel::check` từ chối số cột khác `1` hoặc `2`). `Form::section` nối từng `Section` vào biểu mẫu.

```rust check="Form,Section,columns,section,make"
Form::new()
    .columns(2)
    .section(Section::make("Chính"))
    .section(Section::make("Phụ").aside())
```

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
let page = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
page.assert_ok();
```

:::cards
- forms/sections-and-layout | Khối và bố cục form | Hướng dẫn chi tiết quy tắc lưới 1–2 cột và trường tự trải rộng.
- forms/text-input | TextInput | Bắt đầu thêm trường nhập liệu vào bên trong `Section`.
:::
