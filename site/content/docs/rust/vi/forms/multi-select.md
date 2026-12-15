---
title: MultiSelect
navTitle: MultiSelect
groupTitle: Trường nhập
description: Ô chọn nhiều giá trị từ danh sách tĩnh hoặc quan hệ belongs_to_many trong Rust, hiển thị thẻ đã chọn kèm nút gỡ và tìm kiếm không cần dấu.
order: 40.81
---

`MultiSelect` cho phép chọn nhiều giá trị dạng mảng chuỗi `Vec<String>` (lưu trên cột JSON `Json<Vec<String>>` hoặc quan hệ nhiều-nhiều `belongs_to_many`). Bộ hiển thị vẽ khung chọn mở danh sách nổi nhiều lựa chọn với các thẻ đã chọn có nút gỡ nhanh và phím `Backspace`.

:::showcase field-multi-select

## Cách dùng {#cach-dung}

```rust check="MultiSelect,make,belongs_to_many,label,options,searchable,min_items,max_items,default"
let allergens = MultiSelect::make(Product::allergens)
    .label("Chất gây dị ứng")
    .options([
        ("milk", "Sữa"),
        ("egg", "Trứng"),
        ("nut", "Hạt"),
        ("gluten", "Gluten"),
    ])
    .searchable()
    .max_items(5)
    .default(["milk"]);

let tags = MultiSelect::belongs_to_many("tag_ids", Product::tags, Tag::name)
    .label("Nhãn phân loại")
    .searchable()
    .min_items(1)
    .max_items(10);
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo trường chọn nhiều gắn với cột thoả `StringListValue` (`Vec<String>`, `Option<Vec<String>>`, `Json<Vec<String>>`, `Option<Json<Vec<String>>>`). Truyền cột không phải danh sách chuỗi sẽ báo lỗi ngay lúc biên dịch.

```rust check="MultiSelect,make"
MultiSelect::make(Product::allergens)
```

### `belongs_to_many` {#belongs-to-many}

Gắn trường chọn nhiều ảo theo quan hệ nhiều-nhiều `#[belongs_to_many]` trên model, gửi mảng khoá dưới tên `name` (ví dụ `"tag_ids"`) và tải danh sách lựa chọn từ `GET {path}/_options/{resource}/{name}` theo cột tiêu đề của resource đích.

```rust check="MultiSelect,belongs_to_many"
MultiSelect::belongs_to_many("tag_ids", Product::tags, Tag::name)
```

### `options` {#options}

Cung cấp danh sách cặp `(giá_trị, nhãn)` cố định ngay trong `_schema`. `Panel::check` yêu cầu mỗi `MultiSelect` phải có `.options(..)` tĩnh hoặc quan hệ.

```rust check="MultiSelect,make,options"
MultiSelect::make(Product::allergens).options([("milk", "Sữa"), ("egg", "Trứng")])
```

### `searchable` {#searchable}

Cho phép gõ lọc không phân biệt hoa thường và bỏ dấu tại chỗ với danh sách tĩnh, hoặc tìm kiếm từ xa có trễ 300 ms an toàn bộ gõ tiếng Việt với quan hệ.

```rust check="MultiSelect,make,options,searchable"
MultiSelect::make(Product::allergens)
    .options([("milk", "Sữa"), ("egg", "Trứng")])
    .searchable()
```

### `min_items` và `max_items` {#bounds}

Giới hạn số mục được chọn trong khoảng `1..=100` (`Panel::check` chặn `min_items > max_items` hoặc ngoài khoảng lúc khởi động).

```rust check="MultiSelect,make,options,min_items,max_items"
MultiSelect::make(Product::allergens)
    .options([("milk", "Sữa"), ("egg", "Trứng"), ("nut", "Hạt")])
    .min_items(1)
    .max_items(3)
```

### `default` {#default}

Đặt danh sách khoá được chọn sẵn khi mở biểu mẫu tạo mới.

```rust check="MultiSelect,make,options,default"
MultiSelect::make(Product::allergens)
    .options([("milk", "Sữa"), ("egg", "Trứng")])
    .default(["milk"])
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu Tinoleaf.

```rust check="MultiSelect,make,options,label,required,disabled,hint,placeholder,column_span_full"
MultiSelect::make(Product::allergens)
    .options([("milk", "Sữa"), ("egg", "Trứng")])
    .label("Chất gây dị ứng")
    .placeholder("Chọn chất gây dị ứng")
    .hint("Hiển thị cảnh báo trên trang chi tiết bánh.")
    .required()
    .column_span_full()
```

## Kiểm thử {#kiem-thu}

Kiểm tra gửi mảng giá trị và ràng buộc độ dài danh sách trên input khi tạo hoặc cập nhật bản ghi:

```rust check="parse_string_list,validate_string_list"
let items = tinoleaf::value::parse_string_list(&raw_value)?;
tinoleaf::value::validate_string_list(&items, Some(1), Some(5), None)?;
```

:::cards
- forms/checkbox-list | CheckboxList | Danh sách ô đánh dấu chọn nhiều có mô tả và nút chọn tất cả.
- forms/tags-input | TagsInput | Nhập thẻ tự do an toàn bộ gõ tiếng Việt kèm dải gợi ý.
:::
