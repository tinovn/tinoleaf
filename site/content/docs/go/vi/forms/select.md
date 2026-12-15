---
title: Select
navTitle: Select
groupTitle: Trường nhập
description: Ô chọn danh sách tĩnh hoặc Combobox quan hệ belongs_to trong Go, dùng phương thức generic Relationship và kiểm tra phạm vi dòng của resource đích.
order: 40.3
---

`tinoleaf.NewSelect` hoạt động ở hai chế độ: khi nối chuỗi `.Option(value, label)`, bộ hiển thị vẽ hộp chọn `SelectInput`; khi gắn `.Relationship(func(c *models.Category) *string { return &c.Name })`, bộ hiển thị vẽ `Combobox` tìm kiếm từ xa qua `GET {path}/_options/{resource}/{field}` (tối đa 50 lựa chọn thuộc `Query(ctx, user)` và `CanViewAny` của resource đích).

:::showcase field-select

## Cách dùng {#cach-dung}

```go check="NewSelect,Label,Option,Default,Required,Relationship,Searchable"
status := tinoleaf.NewSelect(&o.Status).
	Label("Trạng thái").
	Option("new", "Chờ xử lý").
	Option("ship", "Đang giao").
	Option("paid", "Đã thanh toán").
	Option("cancel", "Đã huỷ").
	Default("new").
	Required()

category := tinoleaf.NewSelect(&p.CategoryID).
	Label("Danh mục").
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable().
	Required()
```

## Các tuỳ chọn {#tuy-chon}

### `NewSelect` {#new-select}

Khởi tạo ô chọn từ con trỏ trường trạng thái hoặc trường khoá ngoại trên model.

```go check="NewSelect"
tinoleaf.NewSelect(&p.CategoryID)
```

### `Option` {#option}

Thêm một lựa chọn tĩnh `(value, label)` vào `_schema` (gọi nối tiếp nhiều lần theo thứ tự hiển thị).

```go check="NewSelect,Option"
tinoleaf.NewSelect(&o.Status).Option("new", "Chờ xử lý").Option("paid", "Đã thanh toán")
```

### `Relationship` {#relationship}

Liên kết khoá ngoại tới trường tiêu đề của model đích thông qua phương thức generic của Go 1.27. Bước khởi động bắt buộc model đích có resource trong panel; khi ghi, khoá ngoại nằm ngoài `Query` của resource đích bị chặn với lỗi `422`.

```go check="NewSelect,Relationship"
tinoleaf.NewSelect(&p.CategoryID).Relationship(func(c *models.Category) *string { return &c.Name })
```

### `Searchable` {#searchable}

Bật gõ tìm kiếm từ xa (`?q=`) trên `Combobox` quan hệ.

```go check="NewSelect,Relationship,Searchable"
tinoleaf.NewSelect(&p.CategoryID).
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable()
```

### `Default` {#default}

Đặt khoá lựa chọn mặc định dạng chuỗi cho trang tạo mới.

```go check="NewSelect,Default"
tinoleaf.NewSelect(&o.Status).Default("new")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Đầy đủ các phương thức cấu hình chung của trường biểu mẫu Go.

```go check="NewSelect,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewSelect(&p.CategoryID).
	Label("Danh mục bánh").
	Placeholder("Chọn danh mục").
	Hint("Chỉ liệt kê danh mục tài khoản được phép xem.").
	Required().
	ColumnSpanFull()
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_options/products/category_id?q=banh").
	AssertOK()
```

:::cards
- tables/select-filter | SelectFilter | Bộ lọc danh sách và dải chip trên bảng dữ liệu Go.
- resources/scoping | Phạm vi dòng | Cơ chế chống gán khoá ngoại ra ngoài phạm vi `Query`.
:::
