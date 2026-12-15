---
title: Các loại trường
navTitle: Các loại trường
groupTitle: Hướng dẫn
description: Tra cứu mười ba builder trường nhập liệu có kiểm kiểu trong Rust, ràng buộc kiểu cột model, tuỳ chọn dùng chung và ô chọn quan hệ.
order: 42
---

Tinoleaf cung cấp mười ba builder trường nhập liệu trong `tinoleaf::prelude::*`. Mọi builder đều chấp nhận cột `Option<T>` ở mọi vị trí chấp nhận `T`.

## Bảng các builder trường và ràng buộc kiểu {#bang-builder-truong}

| Builder | Ràng buộc cột | Phương thức riêng |
| --- | --- | --- |
| `TextInput` | `TextValue` (`String`) | `.email()`, `.tel()`, `.url()`, `.max_length(u32)`, `.mono()`, `.suffix(..)`, `.default(..)` |
| `Textarea` | `TextValue` (`String`) | `.rows(u8)`, `.max_length(u32)`, `.default(..)` |
| `MoneyInput` | `IntegerValue` (`i64`, `i32`, `u64`…) | `.currency("VND")`, `.decimals(u8)`, `.min(i64)` (mặc định `0`), `.max(i64)`, `.default(i64)` |
| `NumberInput` | `NumberValue` (số nguyên, `f32`, `f64`) | `.min(..)`, `.max(..)`, `.step(..)`, `.suffix(..)`, `.default(..)` |
| `Select` | Mọi cột `T` | `.options([(val, label)])`, `.relationship(Related::title)`, `.searchable()`, `.default(..)` |
| `MultiSelect` | `StringListValue` (`Vec<String>`, `Json<Vec<String>>`), hoặc bảng nối: `MultiSelect::belongs_to_many("tag_ids", Model::tags, Related::title)` | `.options([(val, label)])`, `.relationship(Related::title)`, `.searchable()`, `.min_items(..)`, `.max_items(..)`, `.default(..)` |
| `CheckboxList` | `StringListValue` (`Vec<String>`, `Json<Vec<String>>`) | `.options(..)`, `.options_with_description(..)`, `.columns(1..=3)`, `.bulk_toggleable()`, `.min_items(..)`, `.max_items(..)`, `.default(..)` |
| `Radio` | Mọi cột `T` | `.options(..)`, `.options_with_description(..)`, `.cards()`, `.default(..)` |
| `TagsInput` | `StringListValue` (`Vec<String>`, `Json<Vec<String>>`) | `.suggestions(..)`, `.max_items(..)`, `.max_tag_length(..)`, `.default(..)` |
| `Toggle` | `BoolValue` (`bool`) | `.default(bool)` |
| `DatePicker` | `DateValue` (`civil::Date`) | Trao đổi chuỗi ngày `YYYY-MM-DD` |
| `DateTimePicker` | `DateTimeValue` (`Timestamp`) | Trao đổi chuỗi ngày giờ RFC 3339 theo múi giờ của panel |
| `FileUpload` | `Option<String>` hoặc `Json<Vec<String>>` | `.image()`, `.multiple()`, `.max_files(..)`, `.max_kb(..)`, `.accepted_types(..)`, `.disk(..)`, `.directory(..)` |

## Sáu tuỳ chọn dùng chung cho mọi trường {#tuy-chon-chung}

Tất cả mười hai builder đều có sẵn sáu phương thức cấu hình chung:

- `.label("...")` — ghi đè nhãn tự suy từ tên cột (`category_id` mặc định thành `"Category"`).
- `.required()` — đánh dấu bắt buộc trên giao diện (giữ đồng bộ với `#[validate(required)]` trên struct input).
- `.disabled()` — hiển thị trường ở chế độ chỉ đọc, không cho sửa.
- `.hint("...")` — dòng hướng dẫn phụ bên dưới ô nhập.
- `.placeholder("...")` — chữ gợi ý bên trong ô trống.
- `.column_span_full()` — trải rộng hết hàng trong form hai cột.

## Ô chọn `Select` tĩnh và theo quan hệ {#select-quan-he}

`Select` hỗ trợ danh sách `(giá trị, nhãn)` cố định hoặc tra cứu trực tiếp qua quan hệ `belongs_to` sang một resource khác trong panel:

```rust check="Select,options,relationship,searchable,hint"
Select::make(Order::status)
    .label("Trạng thái")
    .options([("new", "Chờ xử lý"), ("paid", "Đã thanh toán")])
    .required();

Select::make(Order::customer_id)
    .label("Khách")
    .relationship(Customer::name)
    .searchable()
    .hint("Để trống nếu là khách vãng lai.");
```

Khi dùng `.relationship(Customer::name)` (không có `options` tĩnh), renderer tải tối đa 50 lựa chọn từ `GET {path}/_options/{resource}/{field}?q=...`, được lọc đồng thời bởi quyền trên form (`can_create` hoặc `can_update`) và `can_view_any` + `query(user)` của resource đích.

:::cards
- forms/validation | Kiểm tra dữ liệu | Kiểm tra dữ liệu gửi lên và khoá ngoại quan hệ trên máy chủ.
- core-concepts/localization-and-money | Ngôn ngữ, tiền tệ và múi giờ | Hiểu rõ cách lưu số nguyên của `MoneyInput` và mốc thời gian RFC 3339.
:::
