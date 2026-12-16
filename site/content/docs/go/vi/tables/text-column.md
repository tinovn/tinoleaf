---
title: TextColumn
navTitle: TextColumn
groupTitle: Cột bảng
description: Cột văn bản đa năng trong Go hỗ trợ tìm kiếm không dấu, sắp xếp, dòng phụ Description, chữ đơn cách, nút sao chép và tiêu đề quan hệ belongs_to.
order: 50.1
---

`tinoleaf.NewTextColumn` chiếu bất kỳ trường struct nào thành văn bản thuần, hỗ trợ dòng phụ `.Description(&p.Other)`, chữ đơn cách `.Mono()`, nút sao chép `.Copyable()` và nạp tiêu đề quan hệ `.Relationship(..)` qua phạm vi của resource đích.

:::showcase column-text

## Cách dùng {#cach-dung}

```go check="NewTable,NewTextColumn,Column,Label,Searchable,Sortable,Mono,Copyable,Relationship,HideBelow,BreakpointMd"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Searchable().Sortable()).
	Column(
		tinoleaf.NewTextColumn(&p.SKU).
			Label("SKU").
			Mono().
			Copyable().
			Searchable().
			Sortable().
			HideBelow(schema.BreakpointMd),
	).
	Column(
		tinoleaf.NewTextColumn(&p.CategoryID).
			Label("Danh mục").
			Relationship(func(c *models.Category) *string { return &c.Name }).
			HideBelow(schema.BreakpointMd),
	)
```

## Các tuỳ chọn {#tuy-chon}

### `NewTextColumn` {#new-text-column}

Khởi tạo cột chữ từ con trỏ trường trên bản ghi mẫu `p`.

```go check="NewTextColumn"
tinoleaf.NewTextColumn(&p.Name)
```

### `Label` {#label}

Đặt tiêu đề cột trên đầu bảng và nhãn thẻ trên màn hình di động.

```go check="NewTextColumn,Label"
tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm")
```

### `Searchable` {#searchable}

Đưa cột vào phạm vi tìm kiếm `?q=` (bỏ dấu tiếng Việt trên SQLite qua `go/sqlitefold`, PostgreSQL và MySQL / MariaDB). Không dùng trên cột gắn `.Relationship(..)`.

```go check="NewTextColumn,Searchable"
tinoleaf.NewTextColumn(&p.Name).Searchable()
```

### `Sortable` {#sortable}

Cho phép sắp xếp qua `?sort=<cột>&dir=asc|desc` kèm khoá chính làm thứ tự phụ. Không dùng trên cột gắn `.Relationship(..)`.

```go check="NewTextColumn,Sortable"
tinoleaf.NewTextColumn(&p.Name).Sortable()
```

### `Description` {#description}

Chiếu thêm một trường thứ hai trên cùng model để vẽ làm dòng phụ bên dưới dòng chính.

```go check="NewTextColumn,Description"
tinoleaf.NewTextColumn(&c.Name).Description(&c.Email)
```

### `Mono` {#mono}

Hiển thị giá trị bằng phông chữ đơn cách `JetBrains Mono`.

```go check="NewTextColumn,Mono"
tinoleaf.NewTextColumn(&p.SKU).Mono()
```

### `Copyable` {#copyable}

Thêm nút sao chép nhanh bên cạnh giá trị trong ô.

```go check="NewTextColumn,Copyable"
tinoleaf.NewTextColumn(&p.SKU).Copyable()
```

### `Relationship` {#relationship}

Đổi khoá ngoại sang trường tiêu đề của model đích qua phương thức generic Go 1.27, truy vấn qua `Query` và `CanViewAny` của resource đích.

```go check="NewTextColumn,Relationship"
tinoleaf.NewTextColumn(&p.CategoryID).Relationship(func(c *models.Category) *string { return &c.Name })
```

### `HideBelow` {#hide-below}

Ẩn cột dưới điểm ngắt `schema.BreakpointMd` (`768 px`) hoặc `schema.BreakpointLg` (`1024 px`).

```go check="NewTextColumn,HideBelow,BreakpointMd"
tinoleaf.NewTextColumn(&p.SKU).HideBelow(schema.BreakpointMd)
```

### `Limit` {#limit}

Cắt ngắn hiển thị ô ở tối đa `n` ký tự (`1..=500`, `tinoleaf.New` dừng khởi động nếu ngoài khoảng này) kèm tooltip xem đủ nội dung khi rê chuột hoặc focus. Máy chủ luôn giữ nguyên toàn bộ văn bản trong `_rows`, `TableWidget` và xuất CSV.

{{go-snippet:order-note-limit}}

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?q=banh&sort=name&dir=asc").
	AssertOK()
```

:::cards
- forms/text-input | TextInput | Ô nhập chữ một dòng trên biểu mẫu Go.
- tables/sqlitefold | Gói sqlitefold và fold | Cơ chế hàm SQL `tinoleaf_fold` tìm tiếng Việt không dấu.
:::
