---
title: MultiSelect
navTitle: MultiSelect
groupTitle: Trường nhập
description: Ô chọn nhiều giá trị từ danh sách tĩnh hoặc từ bản ghi của resource khác trong Go, hiển thị thẻ đã chọn kèm nút gỡ và tìm kiếm không cần dấu.
order: 40.81
---

`tinoleaf.NewMultiSelect` cho phép chọn nhiều giá trị dạng mảng chuỗi `[]string` (lưu trên cột JSON `db.JSON[[]string]`), lựa chọn là danh sách tĩnh hoặc bản ghi của một resource khác. Bộ hiển thị vẽ danh sách nổi nhiều lựa chọn với các thẻ đã chọn có nút gỡ nhanh và phím `Backspace`.

:::showcase field-multi-select

## Cách dùng {#cach-dung}

```go check="NewMultiSelect,Relationship,Label,Option,Searchable,MinItems,MaxItems,Default"
allergens := tinoleaf.NewMultiSelect(&p.Allergens).
	Label("Chất gây dị ứng").
	Option("milk", "Sữa").
	Option("egg", "Trứng").
	Option("nut", "Hạt").
	Option("gluten", "Gluten").
	Searchable().
	MaxItems(5).
	Default("milk")

tags := tinoleaf.NewMultiSelect(&p.TagIDs).
	Relationship(func(t *models.Tag) *string { return &t.Name }).
	Label("Nhãn phân loại").
	Searchable().
	MinItems(1).
	MaxItems(10)
```

## Các tuỳ chọn {#tuy-chon}

### `NewMultiSelect` {#new-multi-select}

Khởi tạo ô chọn nhiều gắn với con trỏ trường thoả `StringListValue` (`[]string`, `*[]string`, `db.JSON[[]string]`, `*db.JSON[[]string]`).

```go check="NewMultiSelect"
tinoleaf.NewMultiSelect(&p.Allergens)
```

### `Relationship` {#relationship}

Lấy lựa chọn là bản ghi của resource khác, hiện theo trường tiêu đề, tải từ `GET {path}/_options/{resource}/{name}`. Cột danh sách lưu khoá của các bản ghi đã chọn. Khi lưu, máy chủ kiểm từng khoá phải là bản ghi người dùng được xem trong `Query(ctx, user)` của resource đích; một khoá ngoài phạm vi trả `422` trên trường đó và không ghi gì. Khi đọc bản ghi, tiêu đề của từng khoá trả trong `multi_labels`, chỉ gồm bản ghi người dùng được xem.

```go check="NewMultiSelect,Relationship"
tinoleaf.NewMultiSelect(&p.TagIDs).Relationship(func(t *models.Tag) *string { return &t.Name })
```

### `NewMultiSelectRelation` {#new-multi-select-relation}

Chọn nhiều bản ghi qua một quan hệ `belongs_to_many` của model: trường không phải cột, khoá được đọc và lưu thẳng vào bảng nối. Tham số thứ nhất là tên gửi lên (như `"tag_ids"`), thứ hai là tên quan hệ (`db.ColumnName` của trường gắn `model:"belongs_to_many"`, như `Tags` → `"tags"`), thứ ba là trường tiêu đề của model đích.

```go check="NewMultiSelectRelation"
tinoleaf.NewMultiSelectRelation("tag_ids", "tags", func(t *models.Tag) *string { return &t.Name }).Label("Nhãn")
```

- Mở form sửa: giá trị là khoá các bản ghi đã gắn mà người dùng được xem trong `Query(ctx, user)` của resource đích.
- Lưu: chỉ thêm và gỡ trong phạm vi đó, trong cùng giao dịch với bản ghi. Bản ghi đã gắn mà người dùng không được xem vẫn giữ nguyên. Khoá mới ngoài phạm vi trả `422` trên trường và không ghi gì.
- Thân gửi không có trường này thì bảng nối giữ nguyên.
- Panel báo lỗi lúc khởi động khi model không có quan hệ `belongs_to_many` tên đó, khi quan hệ giữ model khác model của trường tiêu đề, hoặc khi trường nằm trong hộp thoại action.

### `Option` và `Options` {#options}

Thêm từng lựa chọn tĩnh `(value, label)` hoặc truyền cả lát `schema.Choice`. Bước khởi động bắt buộc mỗi `MultiSelect` phải có lựa chọn tĩnh hoặc quan hệ.

```go check="NewMultiSelect,Option,Options"
tinoleaf.NewMultiSelect(&p.Allergens).
	Option("milk", "Sữa").
	Option("egg", "Trứng")

tinoleaf.NewMultiSelect(&p.Allergens).
	Options(schema.Choice{Value: "milk", Label: "Sữa"}, schema.Choice{Value: "egg", Label: "Trứng"})
```

### `Searchable` {#searchable}

Bật ô gõ lọc không cần dấu tại chỗ cho danh sách tĩnh hoặc gọi `_options?q=` có trễ 300 ms an toàn bộ gõ tiếng Việt cho quan hệ.

```go check="NewMultiSelect,Option,Searchable"
tinoleaf.NewMultiSelect(&p.Allergens).
	Option("milk", "Sữa").
	Option("egg", "Trứng").
	Searchable()
```

### `MinItems`, `MaxItems` và `Default` {#bounds}

Giới hạn số mục được chọn trong khoảng `1..=100` và đặt giá trị chọn sẵn cho trang tạo mới.

```go check="NewMultiSelect,Option,MinItems,MaxItems,Default"
tinoleaf.NewMultiSelect(&p.Allergens).
	Option("milk", "Sữa").
	Option("egg", "Trứng").
	Option("nut", "Hạt").
	MinItems(1).
	MaxItems(3).
	Default("milk")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Hỗ trợ đầy đủ các phương thức cấu hình chung của trường biểu mẫu Go.

```go check="NewMultiSelect,Option,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewMultiSelect(&p.Allergens).
	Option("milk", "Sữa").
	Option("egg", "Trứng").
	Label("Chất gây dị ứng").
	Placeholder("Chọn chất gây dị ứng").
	Hint("Hiển thị cảnh báo trên trang chi tiết bánh.").
	Required().
	ColumnSpanFull()
```

## Kiểm thử {#kiem-thu}

Kiểm tra giải mã và giới hạn mảng chuỗi bằng bộ hàm dùng chung của gói `tinoleaf`:

```go check="ParseStringList,ValidateStringList"
items, err := tinoleaf.ParseStringList(rawValue)
if err == nil {
	err = tinoleaf.ValidateStringList(items, 1, 5, 0)
}
```

:::cards
- forms/checkbox-list | CheckboxList | Danh sách ô đánh dấu chọn nhiều có mô tả và nút chọn tất cả.
- forms/tags-input | TagsInput | Nhập thẻ tự do an toàn bộ gõ tiếng Việt kèm dải gợi ý.
:::
