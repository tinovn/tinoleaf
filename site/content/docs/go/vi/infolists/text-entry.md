---
title: TextEntry
navTitle: TextEntry
groupTitle: Mục xem chi tiết
description: Mục văn bản chỉ đọc trong Go hỗ trợ chữ đơn cách Mono, nút sao chép Copyable, chữ giữ chỗ Placeholder, liên kết URL/Download, quan hệ belongs_to và trải rộng cả hàng.
order: 55.1
---

`tinoleaf.NewTextEntry` hiển thị bất kỳ trường struct nào dưới dạng văn bản thuần chỉ đọc, hỗ trợ phông đơn cách `.Mono()`, nút sao chép `.Copyable()`, chuỗi giữ chỗ `.Placeholder(..)` khi giá trị rỗng hoặc `null`, liên kết `.URL(..)` / `.Download()`, và nạp tiêu đề quan hệ `.Relationship(..)` qua phương thức generic Go 1.27.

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

### `URL` và `Download` {#url-download}

Gắn liên kết cho mục xem bằng `.URL(func(*M) string)` (trả `""` khi bản ghi không có liên kết); thêm `.Download()` để đánh dấu `link: "download"` (bộ hiển thị vẽ `<a href download>` đi thẳng không qua router SPA, phù hợp để trỏ thẳng tới route `_files` sẵn có của panel). Máy chủ gửi URL trong `InfolistRecord._urls`.

{{go-snippet:product-download-entry}}

- **Luật URL:** bắt đầu bằng `/`, ký tự thứ hai không phải `/`, không chứa `\`, không chứa khoảng trắng hay ký tự điều khiển, dài tối đa `2048` ký tự. URL sai luật bị máy chủ bỏ khỏi `_urls` kèm một dòng `warn` và bộ hiển thị kiểm lại trước khi vẽ.
- **Kiểm lúc khởi động:** gọi `.Download()` khi chưa đặt `.URL(..)` hoặc dùng hàm sai kiểu model `*M` sẽ dừng khởi động.

### `ColumnSpanFull` {#column-span-full}

Cho mục chiếm trọn một hàng ngang bên trong `InfolistSection` nhiều cột (`2` hoặc `3` cột).

```go check="NewTextEntry,ColumnSpanFull"
tinoleaf.NewTextEntry(&c.Email).ColumnSpanFull()
```

:::cards
- infolists | Infolist | Tổ chức thẻ `NewInfolistSection` và cột phụ `.Aside()`.
- tables/text-column | TextColumn | Cột văn bản tương ứng trên bảng danh sách Go.
:::
