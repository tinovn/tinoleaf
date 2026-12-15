---
title: Khối và bố cục form
navTitle: Khối và bố cục form
groupTitle: Hướng dẫn
description: Sắp xếp các trường nhập liệu theo lưới 1 hoặc 2 cột, thẻ Section có hoặc không tiêu đề, cột bên .aside() và trường trải hết hàng trong Rust.
order: 41
---

Một `Form<M>` gom các trường vào một hoặc nhiều thẻ `Section<M>`, hiển thị theo lưới 1 cột hoặc 2 cột tự co giãn theo độ rộng màn hình.

## Số cột của form và khối bên `.aside()` {#so-cot-va-aside}

- **`Form::columns(1 | 2)`:** đặt lưới bên trong khối là `1` (mặc định) hoặc `2` cột (`Panel::check` từ chối giá trị ngoài `1..=2`).
- **`Section::make(title)`:** tạo khối thẻ có tiêu đề; gọi thêm `.description("...")` để đặt câu giải thích bên dưới tiêu đề.
- **`.aside()`:** đưa khối sang cột phụ hẹp bên phải trên màn hình rộng—phù hợp cho nhóm giá bán, tồn kho và công tắc hiển thị đặt cạnh nội dung chính:

{{snippet:product-form}}

## Khối không tiêu đề và trường trải hết chiều ngang {#khong-tieu-de-va-span}

- **Gọi thẳng `.field(..)` trên `Form`:** `form.field(..)` tự gom các trường vào một khối chính không tiêu đề (như trong `CategoryResource` và `CustomerResource`). Bạn cũng có thể tạo tường minh bằng `Section::untitled()`.
- **`.column_span_full()`:** cho phép một trường chiếm trọn cả hai cột trong form hai cột:

```rust check="Form,Section,TextInput,Textarea,columns,description,column_span_full,untitled"
form.columns(2)
    .section(
        Section::make("Chi tiết")
            .description("Thông tin hiển thị trên trang sản phẩm.")
            .field(TextInput::make(Product::name).label("Tên").required())
            .field(TextInput::make(Product::sku).label("SKU").mono().required())
            .field(Textarea::make(Product::description).label("Mô tả").rows(5).column_span_full()),
    )
    .section(Section::untitled().aside().field(Toggle::make(Product::is_visible)))
```

:::cards
- forms/fields | Các loại trường | Xem đầy đủ tám builder trường và ràng buộc kiểu cột lúc biên dịch.
- forms/validation | Kiểm tra dữ liệu | Đồng bộ các trường trên form với quy tắc `CreateInput` và `UpdateInput`.
:::
