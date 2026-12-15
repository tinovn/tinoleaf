---
title: CheckboxList
navTitle: CheckboxList
groupTitle: Trường nhập
description: Danh sách ô đánh dấu chọn nhiều trong Rust xếp 1–3 cột, có mô tả phụ cho từng lựa chọn và nút chọn tất cả.
order: 40.82
---

`CheckboxList` hiển thị toàn bộ lựa chọn ngay trên biểu mẫu để người dùng quét nhanh bằng mắt và chọn nhiều mục cùng lúc. Mặc định trường tự chiếm trọn hàng trong lưới form hai cột, hỗ trợ 1–3 cột đáp ứng, phím mũi tên di chuyển và nút "Chọn tất cả / Bỏ chọn tất cả".

:::showcase field-checkbox-list

## Cách dùng {#cach-dung}

```rust check="CheckboxList,make,label,options_with_description,columns,bulk_toggleable,min_items,max_items,default"
let channels = CheckboxList::make(Product::channels)
    .label("Kênh mở bán")
    .options_with_description([
        ("web", "Website cửa hàng", "Đặt giao tận nơi trong ngày"),
        ("pos", "Quầy tại tiệm", "Bán trực tiếp tại quầy"),
        ("delivery", "Ứng dụng giao hàng", "Đồng bộ thực đơn đối tác giao nhận"),
    ])
    .columns(2)
    .bulk_toggleable()
    .min_items(1)
    .max_items(3)
    .default(["web", "pos"]);
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo danh sách ô đánh dấu gắn với cột thoả `StringListValue` (`Vec<String>`, `Option<Vec<String>>`, `Json<Vec<String>>`, `Option<Json<Vec<String>>>`).

```rust check="CheckboxList,make"
CheckboxList::make(Product::channels)
```

### `options` và `options_with_description` {#options}

Khai báo lựa chọn dạng `(giá_trị, nhãn)` hoặc kèm mô tả phụ `(giá_trị, nhãn, mô_tả)`. `Panel::check` bắt buộc có ít nhất một lựa chọn.

```rust check="CheckboxList,make,options,options_with_description"
CheckboxList::make(Product::channels).options([("web", "Website"), ("pos", "Quầy tại tiệm")]);

CheckboxList::make(Product::channels).options_with_description([
    ("web", "Website cửa hàng", "Đặt giao tận nơi trong ngày"),
    ("pos", "Quầy tại tiệm", "Bán trực tiếp tại quầy"),
]);
```

### `columns` {#columns}

Chia danh sách thành `1`, `2` hoặc `3` cột trên màn hình rộng (tự thu gọn về 1 cột trên điện thoại). `Panel::check` từ chối mọi giá trị ngoài `1..=3`.

```rust check="CheckboxList,make,options,columns"
CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Quầy tại tiệm")])
    .columns(2)
```

### `bulk_toggleable` {#bulk-toggleable}

Hiện nút "Chọn tất cả" / "Bỏ chọn tất cả" ngay phía trên danh sách.

```rust check="CheckboxList,make,options,bulk_toggleable"
CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Quầy tại tiệm")])
    .bulk_toggleable()
```

### `min_items`, `max_items` và `default` {#bounds}

Giới hạn số mục được đánh dấu trong khoảng `1..=100` và đặt giá trị khởi tạo trên biểu mẫu tạo mới.

```rust check="CheckboxList,make,options,min_items,max_items,default"
CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Quầy tại tiệm")])
    .min_items(1)
    .max_items(2)
    .default(["web"])
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Hỗ trợ đầy đủ các phương thức cấu hình chung của trường biểu mẫu Tinoleaf.

```rust check="CheckboxList,make,options,label,required,disabled,hint,column_span_full"
CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Quầy tại tiệm")])
    .label("Kênh mở bán")
    .hint("Chọn ít nhất một kênh để khách đặt mua.")
    .required()
    .column_span_full()
```

## Kiểm thử {#kiem-thu}

Kiểm tra cấu hình `CheckboxList` ở bước `Panel::check` (ví dụ chặn danh sách trống hoặc số cột không hợp lệ):

```rust check="CheckboxList,make,options,columns"
let field = CheckboxList::make(Product::channels)
    .options([("web", "Website"), ("pos", "Quầy tại tiệm")])
    .columns(2);
```

:::cards
- forms/multi-select | MultiSelect | Ô chọn nhiều gọn hơn khi có nhiều lựa chọn hoặc cần tìm kiếm.
- forms/radio | Radio | Chọn duy nhất một giá trị dạng danh sách hoặc thẻ RadioCards.
:::
