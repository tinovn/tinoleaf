---
title: MultiSelect
navTitle: MultiSelect
groupTitle: Trường nhập
description: Ô chọn nhiều giá trị từ danh sách tĩnh, lựa chọn phụ thuộc tính trên máy chủ (options_using) hoặc từ bản ghi của resource khác trong Rust, hiển thị thẻ đã chọn kèm nút gỡ và tìm kiếm không cần dấu.
order: 40.81
---

`MultiSelect` cho phép chọn nhiều giá trị dạng mảng chuỗi `Vec<String>` (lưu trên cột JSON `Json<Vec<String>>`), lựa chọn lấy từ danh sách tĩnh `.options(..)`, tính động trên máy chủ qua `.options_using(..)`, hoặc lấy từ bản ghi của resource khác (`.relationship(..)` / `belongs_to_many`). Bộ hiển thị vẽ khung chọn mở danh sách nổi nhiều lựa chọn với các thẻ đã chọn có nút gỡ nhanh và phím `Backspace`.

:::showcase field-multi-select

## Cách dùng {#cach-dung}

```rust check="MultiSelect,make,relationship,label,options,searchable,min_items,max_items,default"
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

let tags = MultiSelect::make(Product::tag_ids)
    .relationship(Tag::name)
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

### `relationship` {#relationship}

Lấy lựa chọn là bản ghi của resource khác, hiện theo cột tiêu đề, tải từ `GET {path}/_options/{resource}/{name}`. Cột danh sách lưu khoá của các bản ghi đã chọn. Khi lưu, máy chủ kiểm từng khoá phải là bản ghi người dùng được xem trong `query(user)` của resource đích; một khoá ngoài phạm vi trả `422` trên trường đó và không ghi gì. Khi đọc bản ghi, tiêu đề của từng khoá trả trong `multi_labels`, chỉ gồm bản ghi người dùng được xem.

```rust check="MultiSelect,make,relationship"
MultiSelect::make(Product::tag_ids).relationship(Tag::name)
```

### `belongs_to_many` {#belongs-to-many}

Chọn nhiều bản ghi qua một quan hệ `#[belongs_to_many]` của model: trường không phải cột, khoá được đọc và lưu thẳng vào bảng nối. Tham số thứ nhất là tên gửi lên (như `"tag_ids"`), thứ hai là phương thức quan hệ, thứ ba là cột tiêu đề của model đích.

```rust check="MultiSelect,belongs_to_many"
MultiSelect::belongs_to_many("tag_ids", Product::tags, Tag::name).label("Nhãn")
```

- Mở form sửa: giá trị là khoá các bản ghi đã gắn mà người dùng được xem trong `query(user)` của resource đích.
- Lưu: chỉ thêm và gỡ trong phạm vi đó, trong cùng giao dịch với bản ghi. Bản ghi đã gắn mà người dùng không được xem vẫn giữ nguyên. Khoá mới ngoài phạm vi trả `422` trên trường và không ghi gì.
- Thân gửi không có trường này thì bảng nối giữ nguyên.
- Kiểu input nhận trường bằng `#[fill(skip)]` để không ghi vào cột. Không dùng được trong hộp thoại action: `Panel::check` báo lỗi lúc khởi động.

### `options` {#options}

Cung cấp danh sách cặp `(giá_trị, nhãn)` cố định ngay trong `_schema`. `Panel::check` yêu cầu mỗi `MultiSelect` phải có `.options(..)` tĩnh, `.options_using(..)`, hoặc một quan hệ.

```rust check="MultiSelect,make,options"
MultiSelect::make(Product::allergens).options([("milk", "Sữa"), ("egg", "Trứng")])
```

### `options_using` và `depends_on` {#options-using}

Tính danh sách lựa chọn động trên máy chủ cho `MultiSelect::make(..)` hoặc `MultiSelect::make_untyped(..)` qua `POST {path}/_options/{resource}/{field_path}` (tối đa 200 lựa chọn, tự lọc `q` không dấu theo nhãn). Khi khai `.depends_on(["..."])`, bộ hiển thị hỏi lại danh sách mỗi khi trường anh em cùng phạm vi thay đổi.

```rust check="MultiSelect,make,label,searchable,options_using,depends_on,OptionsContext,Choice,new"
MultiSelect::make(Product::allergens)
    .label("Chất gây dị ứng")
    .searchable()
    .depends_on(["category_id"])
    .options_using(|ctx: OptionsContext<User>| async move {
        let is_cake = ctx.form.get("category_id").and_then(|v| v.as_str()) == Some("1");
        Ok(if is_cake {
            vec![Choice::new("milk", "Sữa"), Choice::new("egg", "Trứng")]
        } else {
            vec![Choice::new("gluten", "Lúa mì")]
        })
    })
```

- **Ngữ cảnh `OptionsContext<U>`:** mang `user`, `locale`, `record` (chỉ có sau khi qua `can_update` ở form sửa hoặc `can_run` ở action bản ghi), `form`, `item`, `item_index` và `q`.
- **Nơi dùng được:** form chính, phần tử `Repeater` (cả hai tầng) và hộp thoại action; `Panel::check` chặn dùng trong `RelationManager`, chặn kết hợp với `.options(..)`, `.relationship(..)` hay `belongs_to_many`, và yêu cầu `.depends_on(..)` trỏ trường có thật cùng phạm vi (không trỏ chính nó).
- **Kiểm lại khi lưu:** khi tạo/sửa hoặc chạy action, mọi giá trị trong mảng gửi lên của trường đang hiện và không bị khoá đều phải thuộc danh sách callback trả về (`q` rỗng); chỉ cần một giá trị sai sẽ trả `422` tại đường dẫn của ô (mảng rỗng để luật `required` quyết định; callback lỗi trả `500` có ghi log và không lộ chi tiết).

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
