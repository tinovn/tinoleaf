---
title: Fieldset
navTitle: Fieldset
groupTitle: Bố cục
description: Khung gom nhóm phẳng có tiêu đề phụ và lưới 1–4 cột riêng bên trong một thẻ Section trong Rust, không tạo thẻ nổi lồng nhau.
order: 40.94
---

`Fieldset<M>` gom một nhóm trường liên quan bên trong `Section<M>` bằng thẻ HTML ngữ nghĩa `<fieldset>` và `<legend>` với nền phẳng viền mảnh (không lồng thêm bóng đổ `Card` bên trong `Card`). Mỗi `Fieldset<M>` có thể đặt lưới cột riêng từ `1` đến `4` cột, trong khi dữ liệu gửi qua `_records` vẫn hoàn toàn phẳng.

:::showcase layout-fieldset

## Cách dùng {#cach-dung}

```rust check="Section,Fieldset,TextInput,MoneyInput,NumberInput,make,columns,field,fieldset,column_span"
Section::make("Thông tin sản phẩm")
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
```

## Các tuỳ chọn {#tuy-chon}

### `Fieldset::make` {#make}

Khởi tạo khung nhóm có tiêu đề bắt buộc (`<legend>`). `Panel::check` từ chối tiêu đề rỗng.

```rust check="Fieldset,make"
Fieldset::make("Giá & Tồn kho")
```

### `columns` {#columns}

Đặt số cột từ `1` đến `4` riêng cho lưới bên trong `Fieldset`. Nếu bỏ qua, `Fieldset` kế thừa số cột của `Section` hoặc `Form` chứa nó; trên màn hình nhỏ (`390 px`), mọi lưới tự thu về 1 cột.

```rust check="Fieldset,MoneyInput,NumberInput,make,columns,field"
Fieldset::make("Giá & Tồn kho")
    .columns(3)
    .field(MoneyInput::make(Product::price).label("Giá bán").required())
    .field(MoneyInput::make(Product::compare_price).label("Giá so sánh"))
    .field(NumberInput::make(Product::stock).label("Tồn kho").min(0).suffix("cái"))
```

### `field` và `Section::fieldset` {#field-va-section-fieldset}

`Fieldset::field(..)` thêm từng trường theo thứ tự xuất hiện (hỗ trợ cả `.column_span(1..=4)` và `.column_span_full()`). `Section::fieldset(..)` chèn khung vào đúng vị trí khai báo xen kẽ với các trường khác của `Section`; khi một `Section` có dùng `Fieldset`, lược đồ v1.3 phát `fields: []` và đặt thứ tự kết hợp trong `items`.

```rust check="Section,Fieldset,TextInput,make,fieldset,field"
Section::make("Chi tiết")
    .field(TextInput::make(Product::name).label("Tên"))
    .fieldset(Fieldset::make("Định danh").field(TextInput::make(Product::sku).label("SKU").mono()))
```

## Kiểm tra lúc khởi động {#kiem-tra-khoi-dong}

- `Fieldset::columns(..)` ngoài `1..=4` bị từ chối lúc khởi động.
- `Fieldset` không có trường nào hoặc có tiêu đề rỗng bị từ chối lúc khởi động.
- Trường bên trong `Fieldset` vẫn được phẳng hoá đầy đủ vào `FormSpec` để `_records` và `_options` đọc, ghi và kiểm tra phạm vi quan hệ như trường cấp gốc.

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
let page = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
page.assert_ok();
```

:::cards
- forms/tabs | Tabs | Kết hợp `Fieldset` bên trong biểu mẫu nhiều tab ngang.
- forms/sections-and-layout | Khối và bố cục form | Tổng quan lưới 1–4 cột, `column_span` và quy tắc bố cục.
:::
