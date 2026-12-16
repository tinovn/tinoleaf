---
title: Các loại trường
navTitle: Các loại trường
groupTitle: Hướng dẫn
description: Tra cứu mười bốn builder trường nhập liệu có kiểm kiểu trong Rust, ràng buộc kiểu cột model, tuỳ chọn dùng chung, khoá trường theo điều kiện disabled_when và ô chọn quan hệ.
order: 42
---

Tinoleaf cung cấp mười bốn builder trường nhập liệu trong `tinoleaf::prelude::*`. Mọi builder đều chấp nhận cột `Option<T>` ở mọi vị trí chấp nhận `T`.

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
| `JsonInput` | `JsonValue` (`serde_json::Value`, `String`, `laravel::db::Json<T>` và dạng `Option<...>`) | `.rows(4..=30)`, `.default(..)` |

## Bảy tuỳ chọn dùng chung cho mọi trường {#tuy-chon-chung}

Tất cả mười bốn builder đều có sẵn các phương thức cấu hình chung:

- `.label("...")` — ghi đè nhãn tự suy từ tên cột (`category_id` mặc định thành `"Category"`).
- `.required()` — đánh dấu bắt buộc trên giao diện (giữ đồng bộ với `#[validate(required)]` trên struct input).
- `.disabled()` — hiển thị trường ở chế độ chỉ đọc, không cho sửa.
- `.disabled_when(When<M>)` — khoá trường theo giá trị của một trường khác trong cùng form (xem chi tiết bên dưới).
- `.hint("...")` — dòng hướng dẫn phụ bên dưới ô nhập.
- `.placeholder("...")` — chữ gợi ý bên trong ô trống.
- `.column_span_full()` — trải rộng hết hàng trong form nhiều cột.

## Khoá trường theo điều kiện (`disabled_when`) {#disabled-when}

Gắn `.disabled_when(When::...)` lên trường để tự động khoá ô nhập trên trình duyệt và **bỏ qua giá trị gửi lên trên máy chủ** khi điều kiện đúng:

{{snippet:product-disabled-when}}

Trường gắn `.disabled()` luôn bị khoá theo cùng cách: máy chủ không bao giờ ghi giá trị gửi lên cho trường đó.

### Bảng toán tử `When` {#bang-toan-tu-when}

| Toán tử schema | Hàm Rust | Kiểu trường đích | Kiểu giá trị so sánh |
| --- | --- | --- | --- |
| `eq` | `When::eq(col, val)` | Trường đơn trị (`text`, `textarea`, `select`, `radio`, `toggle`, `number`, `money`, `date`, `datetime`) | `toggle` → `bool`, `number`/`money` → số, còn lại → chuỗi |
| `neq` | `When::neq(col, val)` | Trường đơn trị | Như `eq` |
| `in` | `When::is_in(col, [..])` | Trường đơn trị | Danh sách không rỗng cùng kiểu với cột đích |
| `not_in` | `When::not_in(col, [..])` | Trường đơn trị | Danh sách không rỗng cùng kiểu với cột đích |
| `filled` | `When::filled(col)` | Mọi loại trường | Không nhận giá trị (khác `null`, khác `""`, danh sách khác rỗng) |
| `blank` | `When::blank(col)` | Mọi loại trường | Không nhận giá trị (`null`, `""` hoặc danh sách rỗng) |

### Quy tắc khởi động và giới hạn trong 0.2.1 {#gioi-han-disabled-when}

`Panel::check` kiểm tra lúc khởi động và dừng với hướng dẫn sửa nếu vi phạm:

- Trường đích phải tồn tại trong **cùng form** (ở bất kỳ section hay tab nào), không được trỏ tới chính trường đang khai báo, và không được tự có `disabled_when` (không hỗ trợ xâu chuỗi).
- Với `eq`, `neq`, `is_in`, `not_in`: trường đích phải là trường đơn trị, giá trị phải đúng kiểu cột, và nếu đích là `Select` hoặc `Radio` có `.options(..)` tĩnh thì mọi giá trị so sánh phải nằm trong danh sách lựa chọn.
- Phiên bản `0.2.1` **chưa hỗ trợ** `.disabled_when(..)` trên `FileUpload`, trên `MultiSelect::belongs_to_many`, trong hộp thoại custom action và trong form của relation manager.

### Bắt buộc trên `CreateInput`, `UpdateInput` và hàm `update` {#input-disabled-when}

Khi lưu (`POST` tạo mới hoặc `PATCH` cập nhật), máy chủ dựng trạng thái sau khi gộp từ bản ghi đang lưu (khi sửa) hoặc `.default(..)` của trường (khi tạo), đè bằng các trường gửi lên không bị khoá tĩnh, rồi đánh giá `disabled_when` trên trạng thái đó. Nếu điều kiện đúng, máy chủ **bỏ qua giá trị gửi lên** của trường bị khoá: khi sửa trường đó bị xoá khỏi body gửi lên để giữ nguyên giá trị đang lưu; khi tạo trường đó dùng `.default(..)` hoặc bị xoá để trống.

Vì lý do đó, kiểu `CreateInput` / `UpdateInput` của mọi trường có `disabled_when` **phải chấp nhận trạng thái vắng mặt** (`Option<T>` trên `CreateInput`, `Sometimes<Option<T>>` hoặc `Sometimes<T>` trên `UpdateInput`), và hàm `Resource::update` chỉ ghi những trường có mặt (`Sometimes::Present`) để trường bị khoá không bị ghi đè ngoài ý muốn:

{{snippet:product-update-input}}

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
- forms/json-input | JsonInput & JsonEntry | Nhập và xem dữ liệu JSON có kiểm tra cú pháp, giới hạn 65536 byte và định dạng 2 dấu cách.
- forms/validation | Kiểm tra dữ liệu | Kiểm tra dữ liệu gửi lên và khoá ngoại quan hệ trên máy chủ.
- core-concepts/localization-and-money | Ngôn ngữ, tiền tệ và múi giờ | Hiểu rõ cách lưu số nguyên của `MoneyInput` và mốc thời gian RFC 3339.
:::
