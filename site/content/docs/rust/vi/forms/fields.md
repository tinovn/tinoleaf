---
title: Các loại trường
navTitle: Các loại trường
groupTitle: Hướng dẫn
description: Tra cứu mười lăm builder trường nhập liệu có kiểm kiểu trong Rust, ràng buộc kiểu cột model, tuỳ chọn dùng chung, ẩn hiện visible_when và khoá trường disabled_when, cùng ô chọn quan hệ.
order: 42
---

Tinoleaf cung cấp mười lăm builder trường nhập liệu trong `tinoleaf::prelude::*`. Mọi builder đều chấp nhận cột `Option<T>` ở mọi vị trí chấp nhận `T`.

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
| `Repeater` | `RepeaterValue` (`serde_json::Value`, `laravel::db::Json<T>` và dạng `Option<...>`; không nhận `String`) | `.field(..)`, `.add_label(..)`, `.item_key(..)`, `.item_label(..)`, `.lock_field(..)`, `.reorderable(bool)`, `.collapsible(bool)`, `.cloneable(bool)`, `.min_items(..)`, `.max_items(..)`, `.columns(1..=4)`, `.default(..)` |

## Tuỳ chọn dùng chung cho mọi trường {#tuy-chon-chung}

Tất cả mười lăm builder đều có sẵn các phương thức cấu hình chung (`Repeater` không có `.placeholder(..)`):

- `.label("...")` — ghi đè nhãn tự suy từ tên cột (`category_id` mặc định thành `"Category"`).
- `.required()` — đánh dấu bắt buộc trên giao diện (giữ đồng bộ với `#[validate(required)]` trên struct input).
- `.disabled()` — hiển thị trường ở chế độ chỉ đọc, không cho sửa.
- `.disabled_when(When<M>)` — khoá trường theo giá trị của một trường khác trong cùng phạm vi (xem bên dưới).
- `.visible_when(When<M>)` — ẩn hoặc hiện trường theo giá trị của một trường khác trong cùng phạm vi (xem bên dưới).
- `.hint("...")` — dòng hướng dẫn phụ bên dưới ô nhập.
- `.placeholder("...")` — chữ gợi ý bên trong ô trống (không có trên `Repeater`).
- `.column_span(1..=4)` / `.column_span_full()` — chiếm số cột hoặc trải rộng hết hàng trong form nhiều cột.

## Ẩn hiện và khoá trường theo điều kiện (`visible_when`, `disabled_when`) {#disabled-when}

Gắn `.visible_when(When::...)` để ẩn trường trên trình duyệt khi điều kiện sai, hoặc `.disabled_when(When::...)` để khoá trường khi điều kiện đúng. Ở cả hai trường hợp, máy chủ đều **bỏ qua giá trị gửi lên** cho trường bị ẩn hoặc bị khoá (giống trường gắn `.disabled()` tĩnh):

{{snippet:product-hidden-reason}}

{{snippet:product-disabled-when}}

### Bảng toán tử `When` (gắn cột và không gắn cột) {#bang-toan-tu-when}

Trong form resource và form `RelationManager`, truyền cột model vào `When::eq`, `When::neq`, `When::is_in`, `When::not_in`, `When::filled` hoặc `When::blank`. Bên trong `Repeater` và hộp thoại custom action (khi khai trường bằng `make_untyped`), dùng nhóm hàm không gắn cột tương ứng:

| Toán tử schema | Hàm Rust gắn cột | Hàm Rust không gắn cột | Kiểu trường đích | Kiểu giá trị so sánh |
| --- | --- | --- | --- | --- |
| `eq` | `When::eq(col, val)` | `When::eq_untyped(name, val)` | Trường đơn trị (`text`, `textarea`, `select`, `radio`, `toggle`, `number`, `money`, `date`, `datetime`), cùng `item_key` (chuỗi) và `lock_field` (bool) trong `Repeater` | `toggle` / `lock_field` → `bool`, `number`/`money` → số, còn lại → chuỗi |
| `neq` | `When::neq(col, val)` | `When::neq_untyped(name, val)` | Như `eq` | Như `eq` |
| `in` | `When::is_in(col, [..])` | `When::is_in_untyped(name, [..])` | Như `eq` | 1–50 giá trị cùng kiểu trường đích |
| `not_in` | `When::not_in(col, [..])` | `When::not_in_untyped(name, [..])` | Như `eq` | 1–50 giá trị cùng kiểu trường đích |
| `filled` | `When::filled(col)` | `When::filled_untyped(name)` | Mọi loại trường | Không nhận giá trị (khác `null`, khác `""`, danh sách khác rỗng) |
| `blank` | `When::blank(col)` | `When::blank_untyped(name)` | Mọi loại trường | Không nhận giá trị (`null`, `""` hoặc danh sách rỗng) |

### Kiểm tra lúc khởi động và thứ tự tính {#gioi-han-disabled-when}

`Panel::check` xác minh mọi quy tắc `visible_when` và `disabled_when` lúc khởi động trên form chính, form `RelationManager`, hộp thoại custom action và danh sách trường con của `Repeater`:

- Trường đích phải nằm trong **cùng phạm vi** (mọi section/tab của cùng form, cùng form quan hệ, cùng hộp thoại action, hoặc trường anh em / `item_key` / `lock_field` trong cùng `Repeater`) và không được trỏ vào chính nó.
- **`visible_when` cho phép nối chuỗi** (ví dụ `kind` → `question_type` → `options_hint`), miễn không tạo chu trình (`Panel::check` chặn chu trình). **`disabled_when` không xâu chuỗi** vào một trường khác cũng có `disabled_when`.
- Với `eq`, `neq`, `is_in`, `not_in`: trường đích phải là trường đơn trị, giá trị phải đúng kiểu, và nếu đích là `Select`/`Radio` tĩnh thì mọi giá trị phải thuộc `.options(..)`.
- `.disabled_when(..)` vẫn không hỗ trợ trên `FileUpload` và `MultiSelect::belongs_to_many`.

### Xử lý khi lưu và kiểu input bắt buộc {#input-disabled-when}

Khi lưu (`POST` tạo mới, `PATCH` cập nhật, ghi trên `RelationManager` và gửi hộp thoại action), máy chủ tính điều kiện theo đúng thứ tự khớp trình duyệt:

1. **Gộp trạng thái:** lấy giá trị đang lưu (khi sửa) hoặc `.default(..)` (khi tạo mới và ở hộp thoại action), đè bằng giá trị gửi lên của các trường không bị `.disabled()` tĩnh.
2. **Tính `visible_when` theo thứ tự phụ thuộc:** mọi trường bị ẩn được coi là `null` khi tính các điều kiện `visible_when` và `disabled_when` phụ thuộc vào nó.
3. **Tính `disabled_when`** trên trạng thái đó.

Giá trị gửi lên của trường ẩn hoặc bị khoá đều bị bỏ qua trước bước `validate`: khi sửa giữ nguyên giá trị đang lưu, khi tạo và ở hộp thoại action dùng `.default(..)` hoặc để trống, còn trong phần tử `Repeater` trường con bị ẩn bị bỏ khỏi đối tượng lưu.

Vì vậy, kiểu `CreateInput` / `UpdateInput` của mọi trường có `visible_when` hoặc `disabled_when` **phải chấp nhận trạng thái vắng mặt** (`Option<T>` trên `CreateInput`, `Sometimes<Option<T>>` hoặc `Sometimes<T>` trên `UpdateInput`), và `Resource::update` chỉ ghi các trường `Sometimes::Present`:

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
- forms/repeater | Repeater | Dựng danh sách lặp 2 tầng với khoá phần tử và bảo vệ phần tử đã khoá.
- forms/json-input | JsonInput & JsonEntry | Nhập và xem dữ liệu JSON có kiểm tra cú pháp, giới hạn 65536 byte và định dạng 2 dấu cách.
- forms/validation | Kiểm tra dữ liệu | Kiểm tra dữ liệu gửi lên và khoá ngoại quan hệ trên máy chủ.
- core-concepts/localization-and-money | Ngôn ngữ, tiền tệ và múi giờ | Hiểu rõ cách lưu số nguyên của `MoneyInput` và mốc thời gian RFC 3339.
:::
