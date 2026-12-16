---
title: SelectFilter
navTitle: SelectFilter
groupTitle: Bộ lọc
description: Bộ lọc danh sách thả xuống, dải nút chip hoặc quan hệ từ xa cho bảng Go, luôn ràng buộc tham số truy vấn an toàn.
order: 50.7
---

`tinoleaf.NewSelectFilter` lọc dòng bảng theo tham số `?filter[<tên_cột>]=<giá_trị>`. Bạn có thể nối chuỗi `.Option(value, label)` tĩnh (hiển thị dạng hộp thả xuống hoặc dải nút bấm nhanh `.Chips()`) hoặc nạp từ xa theo `.Relationship(..)` qua `_options`.

:::showcase filter-select

## Cách dùng {#cach-dung}

```go check="NewTable,NewSelectFilter,Filter,Label,Option,Chips,Relationship,Searchable"
tinoleaf.NewTable().
	Filter(
		tinoleaf.NewSelectFilter(&o.Status).
			Label("Trạng thái").
			Option("new", "Chờ xử lý").
			Option("ship", "Đang giao").
			Option("paid", "Đã thanh toán").
			Chips(),
	).
	Filter(
		tinoleaf.NewSelectFilter(&p.CategoryID).
			Label("Danh mục").
			Relationship(func(c *models.Category) *string { return &c.Name }).
			Searchable(),
	)
```

## Các tuỳ chọn {#tuy-chon}

### `NewSelectFilter` {#new-select-filter}

Khởi tạo bộ lọc từ con trỏ trường trạng thái hoặc khoá ngoại trên model. Các tên bộ lọc chưa khai báo đều bị từ chối với mã `422`.

```go check="NewSelectFilter"
tinoleaf.NewSelectFilter(&p.CategoryID)
```

### `Label` {#label}

Đặt nhãn hiển thị trên hộp lọc và viên trạng thái đang lọc.

```go check="NewSelectFilter,Label"
tinoleaf.NewSelectFilter(&p.CategoryID).Label("Danh mục")
```

### `Option` {#option}

Thêm một lựa chọn tĩnh `(value, label)` vào `_schema`.

```go check="NewSelectFilter,Option"
tinoleaf.NewSelectFilter(&o.Status).Option("new", "Chờ xử lý").Option("paid", "Đã thanh toán")
```

### `Chips` {#chips}

Hiển thị bộ lọc tĩnh đầu tiên thành dải nút chip bấm một chạm ngay trên thanh `FilterBar`.

```go check="NewSelectFilter,Option,Chips"
tinoleaf.NewSelectFilter(&o.Status).
	Option("new", "Chờ xử lý").
	Option("paid", "Đã thanh toán").
	Chips()
```

### `Relationship` và `Searchable` {#relationship}

Nạp tối đa 50 lựa chọn từ `GET {path}/_options/{resource}/{field}` qua `Query` và `CanViewAny` của resource đích, hỗ trợ tìm kiếm từ xa khi bật `.Searchable()`.

```go check="NewSelectFilter,Relationship,Searchable"
tinoleaf.NewSelectFilter(&p.CategoryID).
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable()
```

### `Default` {#default}

Đặt giá trị mặc định cho bộ lọc khi người dùng mở trang danh sách lần đầu chưa có tham số `filter[<tên>]` trên URL. Nếu bộ lọc có `.Option(..)` tĩnh, `tinoleaf.New` dừng khởi động khi giá trị `Default` không nằm trong danh sách lựa chọn.

```go check="NewSelectFilter,Option,Default"
tinoleaf.NewSelectFilter(&o.Status).
	Option("new", "Chờ xử lý").
	Option("paid", "Đã thanh toán").
	Default("new")
```

Máy chủ **không** tự áp giá trị mặc định khi yêu cầu `_rows` hoặc `_export` không gửi tham số; renderer tự áp `default` vào URL. Khi người dùng xoá bộ lọc, tham số rỗng `?filter[<tên>]=` được máy chủ bỏ qua (không lọc theo cột đó, trả `200` trên cả `_rows` lẫn `_export`).

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK,AssertStatus"
admin := client.ActingAs(adminUser)
admin.Get("/admin/_rows/products?filter[category_id]=1").AssertOK()
admin.Get("/admin/_rows/products?filter[category_id]=").AssertOK()
admin.Get("/admin/_rows/products?filter[undeclared]=1").AssertStatus(422)
```

:::cards
- tables/ternary-filter | TernaryFilter | Bộ lọc ba trạng thái Tất cả / Đúng / Sai cho trường boolean.
- forms/select | Select | Ô chọn tĩnh và `Combobox` quan hệ trên biểu mẫu Go.
:::
