---
title: Select
navTitle: Select
groupTitle: Trường nhập
description: Ô chọn danh sách tĩnh, lựa chọn phụ thuộc tính trên máy chủ (options_using) hoặc Combobox quan hệ belongs_to trong Rust, luôn đối chiếu quyền và phạm vi dòng trên máy chủ.
order: 40.3
---

`Select` hoạt động ở ba chế độ: với `.options(..)` tĩnh, bộ hiển thị vẽ hộp chọn `SelectInput`; với `.relationship(Target::title)`, bộ hiển thị vẽ `Combobox` tìm kiếm từ xa qua `GET {path}/_options/{resource}/{field}` (tối đa 50 lựa chọn thuộc `TargetResource::query(user)` và `can_view_any`); với `.options_using(..)`, máy chủ tính danh sách động theo ngữ cảnh biểu mẫu qua `POST {path}/_options/{resource}/{field_path}` (tối đa 200 lựa chọn) và tự động hỏi lại khi các trường trong `.depends_on(..)` thay đổi.

:::showcase field-select

## Cách dùng {#cach-dung}

```rust check="Select,make,label,options,relationship,searchable,required,default"
let status = Select::make(Order::status)
    .label("Trạng thái")
    .options([
        ("new", "Chờ xử lý"),
        ("ship", "Đang giao"),
        ("paid", "Đã thanh toán"),
        ("cancel", "Đã huỷ"),
    ])
    .default("new")
    .required();

let category = Select::make(Product::category_id)
    .label("Danh mục")
    .relationship(Category::name)
    .searchable()
    .required();
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo ô chọn gắn với cột trạng thái hoặc cột khoá ngoại trên model.

```rust check="Select,make"
Select::make(Product::category_id)
```

### `options` {#options}

Cung cấp danh sách cặp `(giá_trị, nhãn)` cố định ngay trong `_schema`, không cần gọi `_options`.

```rust check="Select,make,options"
Select::make(Order::status).options([("new", "Chờ xử lý"), ("paid", "Đã thanh toán")])
```

### `relationship` {#relationship}

Liên kết khoá ngoại với cột tiêu đề của model đích. `Panel::check` bắt buộc model đích phải có resource đăng ký trong cùng panel, và khi lưu máy chủ kiểm tra bản ghi được chọn phải nằm trong `query(user)` của resource đích (ngoài phạm vi trả `422`).

```rust check="Select,make,relationship"
Select::make(Product::category_id).relationship(Category::name)
```

### `options_using` và `depends_on` {#options-using}

Tính danh sách lựa chọn động trên máy chủ cho `Select` không gắn quan hệ (cả `Select::make(..)` lẫn `Select::make_untyped(..)`). Khi trường có `.depends_on(["..."])`, mỗi lần giá trị các trường anh em cùng phạm vi thay đổi, bộ hiển thị gửi `POST {path}/_options/{resource}/{field_path}` để lấy danh sách mới (máy chủ tự lọc `q` không phân biệt hoa thường và dấu tiếng Việt theo nhãn, trần 200 lựa chọn).

Ví dụ trong Shop — nhóm lựa chọn phụ thuộc nhau bên trong `Repeater`:

{{snippet:product-dependent-options}}

Callback nhận `OptionsContext<U>` với các trường:

| Trường | Ý nghĩa |
| --- | --- |
| `user`, `locale` | Người dùng đang đăng nhập (`Arc<U>`) và ngôn ngữ của panel (`Locale`) |
| `record` | `Option<String>` khoá bản ghi đang sửa hoặc đang chạy action; chỉ có sau khi qua `can_update` (form sửa) hoặc `can_run` (action bản ghi) |
| `form` | `Map<String, Value>` giá trị hiện tại của toàn bộ form hoặc hộp thoại (do client gửi khi hỏi `_options`, chỉ dùng để lọc; do máy chủ chuẩn hoá khi kiểm lại lúc lưu) |
| `item` | `Option<Map<String, Value>>` phần tử `Repeater` đang chứa trường (nếu có) |
| `item_index` | `Vec<usize>` vị trí phần tử `Repeater` (ví dụ `[1]` hoặc `[1, 0]`); rỗng ngoài `Repeater` |
| `q` | Chuỗi tìm kiếm người dùng gõ (rỗng khi máy chủ kiểm lại lúc lưu) |

Quy tắc phạm vi và kiểm lại khi lưu:

- **Nơi dùng được:** form chính, phần tử `Repeater` (cả hai tầng) và hộp thoại custom action; **không** dùng trong form của `RelationManager` (`Panel::check` dừng khởi động).
- **Không kết hợp:** không dùng chung với `.options(..)` tĩnh hoặc `.relationship(..)`; `.depends_on(..)` phải chỉ tới 1–10 trường có thật trong cùng phạm vi, không trùng và không trỏ chính nó.
- **Kiểm lại khi lưu:** ở `_records` tạo/sửa (cả hai tầng `Repeater`) và `_action` hộp thoại, máy chủ gọi lại callback cho từng trường `options_using` đang hiện, không bị khoá và có giá trị (giá trị rỗng để luật `required` quyết định); giá trị ngoài danh sách trả `422` tại đường dẫn của ô (ví dụ `option_groups.1.show_if_value`), callback lỗi trả `500` có ghi log và không lộ chi tiết.

### `searchable` {#searchable}

Cho phép gõ tìm kiếm trực tiếp trên `Combobox` quan hệ (`?q=`).

```rust check="Select,make,relationship,searchable"
Select::make(Product::category_id).relationship(Category::name).searchable()
```

### `default` {#default}

Đặt giá trị lựa chọn mặc định dạng chuỗi khi mở biểu mẫu tạo mới.

```rust check="Select,make,default"
Select::make(Order::status).default("new")
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Đầy đủ các phương thức chung của trường biểu mẫu Tinoleaf.

```rust check="Select,make,label,required,disabled,hint,placeholder,column_span_full"
Select::make(Product::category_id)
    .label("Danh mục bánh")
    .placeholder("Chọn danh mục")
    .hint("Chỉ hiển thị danh mục tài khoản được quyền xem.")
    .required()
    .column_span_full()
```

## Kiểm thử {#kiem-thu}

Kiểm tra danh sách lựa chọn trả về từ `_options` và chặn khoá ngoại ngoài phạm vi (`422`):

```rust check="get,acting_as,assert_ok"
let opts = app
    .get("/admin/_options/products/category_id?q=banh")
    .acting_as(&admin)
    .await;
opts.assert_ok();
```

:::cards
- tables/select-filter | SelectFilter | Bộ lọc danh sách và dải chip trên bảng dữ liệu.
- resources/scoping | Phạm vi dòng | Cơ chế chống gán khoá ngoại ra ngoài phạm vi `query(user)`.
:::
