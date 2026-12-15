---
title: Khối và bố cục form
navTitle: Khối và bố cục form
groupTitle: Hướng dẫn
description: Sắp xếp biểu mẫu Rust theo lưới 1 đến 4 cột, thẻ Section, tab ngang Tab, khung Fieldset phẳng, cột bên .aside() và độ rộng cột column_span.
order: 41
---

Một `Form<M>` sắp xếp các trường theo hai hướng: danh sách các thẻ `Section<M>` ở cấp gốc, hoặc chia thành nhiều tab ngang qua `Form::tabs(..)` (mỗi tab chứa một hay nhiều `Section<M>`). Bên trong mỗi `Section<M>`, bạn có thể đặt lưới từ `1` đến `4` cột, trộn trường rời với các khung `Fieldset<M>` phẳng, và chỉ định độ rộng ô theo từng trường bằng `.column_span(1..=4)` hoặc `.column_span_full()`.

## Số cột từ 1 đến 4 và độ rộng ô {#so-cot-va-do-rong}

- **`Form::columns(1..=4)`:** đặt số cột mặc định cho toàn bộ biểu mẫu (`Panel::check` từ chối giá trị ngoài `1..=4`).
- **`Section::columns(1..=4)` và `Fieldset::columns(1..=4)`:** ghi đè số cột riêng cho từng khối hoặc khung nhóm; trên màn hình nhỏ (`390 px`), mọi lưới 2–4 cột tự xếp về 1 cột để không tràn ngang.
- **`.column_span(1..=4)` và `.column_span_full()`:** cho phép từng trường chiếm `1` đến `4` cột hoặc trải hết toàn bộ hàng của lưới chứa nó.
- **`.aside()`:** đưa `Section` sang cột phụ hẹp bên phải trên màn hình rộng (dùng được ở cả cấp gốc lẫn bên trong từng `Tab`).

```rust check="Form,Section,Fieldset,TextInput,MoneyInput,NumberInput,Textarea,columns,description,column_span,column_span_full,fieldset"
form.columns(2)
    .section(
        Section::make("Chi tiết sản phẩm")
            .description("Tên, mã và mức giá hiển thị trên cửa hàng.")
            .columns(3)
            .field(TextInput::make(Product::name).label("Tên").column_span(2).required())
            .field(TextInput::make(Product::sku).label("SKU").mono().required())
            .fieldset(
                Fieldset::make("Giá & Tồn kho")
                    .columns(3)
                    .field(MoneyInput::make(Product::price).label("Giá bán").required())
                    .field(MoneyInput::make(Product::compare_price).label("Giá so sánh"))
                    .field(NumberInput::make(Product::stock).label("Tồn kho").min(0).suffix("cái")),
            )
            .field(Textarea::make(Product::description).label("Mô tả").rows(5).column_span_full()),
    )
```

## Chia tab ngang và khung nhóm `Fieldset` {#tab-va-fieldset}

Với tài nguyên nhiều trường như `ProductResource` trong ứng dụng mẫu Shop, chia thành 2 tab giúp người dùng tập trung vào từng nhóm thông tin mà không mất dữ liệu khi chuyển tab; nếu có lỗi kiểm tra ở tab đang ẩn, bộ hiển thị tự chuyển về tab đó và gắn nhãn số lỗi màu đỏ:

{{snippet:product-form}}

- **Không trộn cấp gốc với tab:** `Panel::check` từ chối biểu mẫu vừa gọi `.section(..)` / `.field(..)` ở cấp gốc vừa gọi `.tabs(..)` / `.tab(..)`, đồng thời từ chối tab rỗng, `Fieldset` rỗng hoặc trùng tên trường giữa các tab.
- **Khối không tiêu đề:** gọi thẳng `form.field(..)` hoặc `tab.field(..)` tự gom các trường vào một khối không tiêu đề (tương đương `Section::untitled()`).
- **Dữ liệu `_records` luôn phẳng:** `Tab`, `Section` và `Fieldset` chỉ là lớp bố cục hiển thị; máy chủ vẫn đọc và ghi toàn bộ trường trên một đối tượng JSON phẳng duy nhất.

:::cards
- forms/tabs | Tabs | Chia biểu mẫu dài thành nhiều tab ngang kèm đếm lỗi và tự nhảy về ô lỗi.
- forms/fieldset | Fieldset | Khung gom nhóm phẳng có tiêu đề và lưới 1–4 cột riêng bên trong Section.
- forms/section | Section | Thẻ gom nhóm trường có tiêu đề, mô tả và cột phụ aside.
- forms/validation | Kiểm tra dữ liệu | Đồng bộ các trường trên form với quy tắc `CreateInput` và `UpdateInput`.
:::
