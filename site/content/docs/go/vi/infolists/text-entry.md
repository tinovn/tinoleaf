---
title: TextEntry
navTitle: TextEntry
groupTitle: Mục xem chi tiết
description: Mục văn bản chỉ đọc trong Go hỗ trợ chữ đơn cách Mono, nút sao chép Copyable, chữ giữ chỗ Placeholder, quan hệ belongs_to và trải rộng cả hàng.
order: 55.1
---

`tinoleaf.NewTextEntry` hiển thị bất kỳ trường struct nào dưới dạng văn bản thuần chỉ đọc, hỗ trợ phông đơn cách `.Mono()`, nút sao chép `.Copyable()`, chuỗi giữ chỗ `.Placeholder(..)` khi giá trị rỗng hoặc `null`, và nạp tiêu đề quan hệ `.Relationship(..)` qua phương thức generic Go 1.27.

:::showcase entry-text

## Cách dùng {#cach-dung}

```go check="NewInfolistSection,NewTextEntry,Entry,Label,Mono,Copyable,Placeholder,Relationship,ColumnSpanFull"
tinoleaf.NewInfolistSection("Thông tin đơn hàng").
	Entry(tinoleaf.NewTextEntry(&o.Code).Label("Mã đơn").Mono().Copyable()).
	Entry(
		tinoleaf.NewTextEntry(&o.CustomerID).
			Label("Khách hàng").
			Relationship(func(c *models.Customer) *string { return &c.Name }).
			Placeholder("Khách lẻ"),
	).
	Entry(
		tinoleaf.NewTextEntry(&o.Code).
			Label("Ghi chú").
			Placeholder("Không có ghi chú").
			ColumnSpanFull(),
	)
```

## Các tuỳ chọn {#tuy-chon}

### `NewTextEntry` {#new-text-entry}

Khởi tạo mục văn bản từ con trỏ trường trên bản ghi mẫu (sẽ panic ngay nếu truyền `nil`).

```go check="NewTextEntry"
tinoleaf.NewTextEntry(&o.Code)
```

### `Label` {#label}

Đặt nhãn hiển thị cạnh hoặc phía trên giá trị. Nếu bỏ qua, Tinoleaf tự suy từ tên cột (`customer_id` → `Customer`).

```go check="NewTextEntry,Label"
tinoleaf.NewTextEntry(&o.Code).Label("Mã đơn")
```

### `Mono` {#mono}

Hiển thị giá trị bằng phông chữ đơn cách `JetBrains Mono`, phù hợp cho mã đơn, SKU hoặc số điện thoại.

```go check="NewTextEntry,Mono"
tinoleaf.NewTextEntry(&o.Code).Mono()
```

### `Copyable` {#copyable}

Thêm nút sao chép nhanh bên cạnh giá trị kèm nhãn trợ năng rõ nghĩa.

```go check="NewTextEntry,Copyable"
tinoleaf.NewTextEntry(&o.Code).Copyable()
```

### `Placeholder` {#placeholder}

Đặt chuỗi văn bản màu mờ hiển thị khi giá trị là `null` hoặc chuỗi rỗng (mặc định hiển thị `—`).

```go check="NewTextEntry,Placeholder"
tinoleaf.NewTextEntry(&c.Phone).Placeholder("Chưa cập nhật")
```

### `Relationship` {#relationship}

Đổi khoá ngoại sang trường tiêu đề của model đích qua phương thức generic Go 1.27, truy vấn qua `Query` và `CanViewAny` của resource đích. Khoá JSON phát ra có dạng `<tên_quan_hệ>.<cột_tiêu_đề>` (ví dụ `customer.name`); nếu thiếu quyền xem resource đích, giá trị trả `null` và hiển thị `Placeholder` hoặc `—`.

```go check="NewTextEntry,Relationship"
tinoleaf.NewTextEntry(&o.CustomerID).Relationship(func(c *models.Customer) *string { return &c.Name })
```

### `ColumnSpanFull` {#column-span-full}

Cho mục chiếm trọn một hàng ngang bên trong `InfolistSection` nhiều cột (`2` hoặc `3` cột).

```go check="NewTextEntry,ColumnSpanFull"
tinoleaf.NewTextEntry(&c.Email).ColumnSpanFull()
```

:::cards
- infolists | Infolist | Tổ chức thẻ `NewInfolistSection` và cột phụ `.Aside()`.
- tables/text-column | TextColumn | Cột văn bản tương ứng trên bảng danh sách Go.
:::
