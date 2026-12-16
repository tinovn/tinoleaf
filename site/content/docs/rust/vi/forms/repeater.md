---
title: Repeater
navTitle: Repeater
groupTitle: Trường nhập
description: Builder danh sách lặp Repeater trong Rust hỗ trợ tối đa 2 tầng lồng nhau, khoá phần tử item_key và lock_field do máy chủ giữ, trường con theo điều kiện và kéo thả đổi thứ tự.
order: 40.88
---

`Repeater` chỉnh sửa danh sách các đối tượng có cấu trúc lưu trong cột JSON (`serde_json::Value`, `laravel::db::Json<T>` hoặc dạng `Option<...>`; cột `String` bị chặn ngay lúc biên dịch). `Repeater` dùng được trên form của resource và form của `RelationManager` (không dùng trong hộp thoại action), hỗ trợ tối đa hai tầng lồng nhau và máy chủ kiểm soát toàn bộ hình dạng, khoá và cờ khoá.

## Ví dụ hai tầng trong Shop {#vi-du-form}

Ứng dụng mẫu Shop cấu hình nhóm lựa chọn sản phẩm có `Repeater` con `values`, khoá `code` và cờ `locked` do máy chủ giữ, khoá trường theo `disabled_when` khi phần tử đã khoá và ẩn hiện bằng `visible_when` giữa ghi chú ô màu với danh sách giá trị:

{{snippet:product-option-groups}}

## Gán `item_key` khi tạo và cập nhật {#gan-item-key}

Tinoleaf không tự sinh khoá cho phần tử mới: khi tạo mọi khoá gửi lên đều bị bỏ, còn khi sửa mọi phần tử có khoá không khớp phần tử đang lưu ở cùng tầng và cùng phần tử cha sẽ bị bỏ khoá để trở thành phần tử mới. Ứng dụng tự đặt khoá ổn định (như `g_1`, `v_1`) trong `Resource::create` và `Resource::update`:

{{snippet:product-option-group-codes}}

## Các phương thức cấu hình {#phuong-thuc}

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `Repeater::make(col)` | — | Repeater tầng ngoài gắn với cột JSON thoả `RepeaterValue` |
| `Repeater::make_untyped("name")` | — | Repeater tầng con (tầng 2) đặt bên trong `Repeater` cha |
| `.field(..)` | Bắt buộc (`1..=30`) | Thêm một trường con không gắn cột (`TextInput::make_untyped(..)`, `Select::make_untyped(..)`, `Repeater::make_untyped(..)`, …) |
| `.add_label("...")` | Mặc định theo ngôn ngữ | Nhãn nút thêm phần tử mới |
| `.item_key("code")` | Không có | Khoá chuỗi do máy chủ giữ để khớp phần tử cũ khi cập nhật |
| `.item_label("name")` | Không có | Tên trường con hiện làm tiêu đề thẻ (không được trỏ tới `Repeater` con) |
| `.lock_field("locked")` | Không có | Cờ boolean do máy chủ giữ, đánh dấu phần tử không được xoá; cần khai kèm `item_key` |
| `.reorderable(bool)` | `true` | Bật kéo thả và nút chuyển lên/xuống (ẩn khỏi schema khi `false`) |
| `.collapsible(bool)` | `false` | Cho phép thu gọn và mở rộng từng phần tử |
| `.cloneable(bool)` | `false` | Thêm nút nhân bản (bản sao luôn mới, không khoá và không mang `item_key`) |
| `.min_items(u16)` | Không có (`0..=200`) | Số phần tử tối thiểu khi lưu |
| `.max_items(u16)` | `200` (`1..=200`) | Số phần tử tối đa khi lưu |
| `.columns(u8)` | `1` (`1..=4`) | Số cột lưới của trường con trong mỗi phần tử |
| `.default([..])` | Không có | Danh sách phần tử `RepeaterItem` khởi tạo sẵn trên form tạo mới |

Các tuỳ chọn chung `.label(..)`, `.required()`, `.disabled()`, `.disabled_when(..)`, `.visible_when(..)`, `.hint(..)`, `.column_span(..)` và `.column_span_full()` đều được hỗ trợ (không có `placeholder`).

Bên trong `Repeater`, điều kiện cho trường con dùng nhóm hàm không gắn cột (`When::eq_untyped`, `When::neq_untyped`, `When::is_in_untyped`, `When::not_in_untyped`, `When::filled_untyped`, `When::blank_untyped`), có thể trỏ tới trường con anh em cũng như `item_key` (kiểu chuỗi) và `lock_field` (kiểu boolean) của chính `Repeater` đó.

## Lựa chọn phụ thuộc trong phần tử Repeater {#lua-chon-phu-thuoc}

Các trường `Select::make_untyped(..)` và `MultiSelect::make_untyped(..)` bên trong `Repeater` (cả hai tầng, trên form của resource) có thể dùng `.options_using(..)` và `.depends_on(..)` để tính lựa chọn theo toàn bộ form và chính phần tử đang sửa. Bộ hiển thị gọi `POST {path}/_options/{resource}/{field_path}` với đường dẫn dấu chấm **không có chỉ số** (ví dụ `option_groups.show_if_value`), kèm `form`, `item` và `item_index` (ví dụ `[1]` hoặc `[1, 0]`).

Trong Shop, mỗi nhóm lựa chọn có thể chọn chỉ hiện khi khách đã chọn một giá trị ở nhóm đứng trước:

{{snippet:product-dependent-options}}

Khi lưu, máy chủ chạy lại từng callback của các trường con `options_using` đang hiện và không bị khoá với `form` đã chuẩn hoá, `item` và `item_index` tương ứng (`q` rỗng); giá trị ngoài danh sách trả `422` theo đường dẫn đầy đủ như `option_groups.1.show_if_value`. `Repeater` nằm trong form của `RelationManager` không dùng được `options_using`.

## Kiểm tra lúc boot và quy tắc lưu trên máy chủ {#quy-tac-may-chu}

`Panel::check` dừng khởi động nếu `Repeater` đặt trong hộp thoại action, lồng quá 2 tầng, khai 0 hoặc hơn 30 trường con, chứa trường con bị cấm (`FileUpload`, `JsonInput`, `Select`/`MultiSelect` quan hệ, hoặc `options_using` trong form `RelationManager`), trùng tên trường con với `item_key`/`lock_field`, `item_label` trỏ tới trường không có hoặc tới `Repeater` con, `min_items > max_items`, `depends_on` trỏ ra ngoài phạm vi phần tử hoặc tự trỏ chính nó, hoặc `column_span` của trường con lớn hơn `columns` của `Repeater`.

Khi `POST` hoặc `PATCH`, máy chủ chuẩn hoá và kiểm tra đệ quy trước khi chạy `CreateInput` / `UpdateInput`, trả lỗi `422` theo đường dẫn dấu chấm (ví dụ `option_groups.1.values.0.label`):

1. **Hình dạng và kiểu:** giá trị phải là mảng object hoặc `null` (`null` thành `[]`); khoá lạ bị bỏ; kiểm chặt kiểu JSON theo từng loại trường con.
2. **Số phần tử:** áp `min_items`, `max_items` (trần mặc định `200`) và `required` (ít nhất 1 phần tử).
3. **Khoá và cờ khoá do máy chủ giữ:** trùng `item_key` trả `422` ở `<truong>.<i>`; giá trị `lock_field` do client gửi luôn bị bỏ qua (phần tử cũ lấy lại cờ đang lưu, phần tử mới là `false`).
4. **Chống xoá phần tử đã khoá:** xoá phần tử khoá, xoá phần tử cha có con đang khoá, ẩn `Repeater` con có phần tử khoá, hoặc chuyển phần tử con khoá sang cha khác đều trả `422` ở khoá của `Repeater`.
5. **Trường con theo điều kiện:** tính `visible_when` theo thứ tự phụ thuộc (trường ẩn coi là `null` và bỏ khỏi phần tử khi lưu), rồi tính `disabled_when` (phần tử cũ giữ giá trị đang lưu, phần tử mới dùng `default` hoặc bỏ).
6. **Lựa chọn phụ thuộc (`options_using`):** kiểm lại mọi trường con `options_using` đang hiện, không bị khoá và có giá trị theo trạng thái đã chuẩn hoá (`422` tại đường dẫn của ô nếu sai).

## Hiện giá trị `Repeater` trên trang xem {#trang-xem}

Tinoleaf không thêm loại entry riêng cho `Repeater`. Để xem dữ liệu JSON đã lưu trên trang chi tiết chỉ đọc, dùng `JsonEntry::make(Product::option_groups)`:

```rust check="JsonEntry,make,label,placeholder,column_span_full"
JsonEntry::make(Product::option_groups)
    .label("Nhóm lựa chọn")
    .placeholder("Chưa có nhóm lựa chọn")
    .column_span_full()
```

:::cards
- forms/fields | Các loại trường | Xem bảng đủ mười lăm builder trường, `visible_when` và `When::*_untyped`.
- forms/json-input | JsonInput & JsonEntry | Hiển thị dữ liệu JSON chỉ đọc trên trang xem chi tiết infolist.
:::
