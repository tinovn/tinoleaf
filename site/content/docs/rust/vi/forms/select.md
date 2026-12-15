---
title: Select
navTitle: Select
groupTitle: Trường nhập
description: Ô chọn danh sách tĩnh hoặc Combobox quan hệ belongs_to trong Rust, luôn đối chiếu quyền và phạm vi dòng của resource đích trên máy chủ.
order: 40.3
---

`Select` hoạt động ở hai chế độ: khi truyền `.options(..)` tĩnh, bộ hiển thị vẽ hộp chọn `SelectInput`; khi gắn `.relationship(Target::title)`, bộ hiển thị vẽ `Combobox` tìm kiếm từ xa qua `GET {path}/_options/{resource}/{field}` (tối đa 50 lựa chọn thuộc `TargetResource::query(user)` và `can_view_any`).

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
