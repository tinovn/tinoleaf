---
title: Fieldset
navTitle: Fieldset
groupTitle: Bố cục
description: Khung gom nhóm phẳng có tiêu đề phụ và lưới 1–4 cột riêng bên trong NewSection của Go, không tạo thẻ nổi lồng nhau.
order: 40.94
---

`tinoleaf.NewFieldset` gom một nhóm trường liên quan bên trong `*tinoleaf.Section` bằng thẻ HTML ngữ nghĩa `<fieldset>` và `<legend>` với nền phẳng viền mảnh (không lồng thêm bóng đổ `Card` trong `Card`). Mỗi `Fieldset` có thể đặt lưới cột riêng từ `1` đến `4` cột, còn dữ liệu `_records` vẫn giữ dạng đối tượng JSON phẳng.

:::showcase layout-fieldset

## Cách dùng {#cach-dung}

```go check="NewSection,NewFieldset,NewTextInput,NewMoneyInput,NewNumberInput,Columns,Field,Fieldset,ColumnSpan"
tinoleaf.NewSection("Thông tin sản phẩm").
	Columns(3).
	Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").ColumnSpan(2).Required()).
	Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono().Required()).
	Fieldset(
		tinoleaf.NewFieldset("Giá & Tồn kho").
			Columns(3).
			Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá bán").Required()).
			Field(tinoleaf.NewMoneyInput(&p.ComparePrice).Label("Giá so sánh")).
			Field(tinoleaf.NewNumberInput(&p.Stock).Label("Tồn kho").Min(0).Suffix("cái")),
	)
```

## Các tuỳ chọn {#tuy-chon}

### `NewFieldset` {#new-fieldset}

Khởi tạo khung nhóm có tiêu đề bắt buộc (`<legend>`). Bước kiểm lúc khởi động từ chối tiêu đề rỗng.

```go check="NewFieldset"
tinoleaf.NewFieldset("Giá & Tồn kho")
```

### `Columns` {#columns}

Đặt số cột từ `1` đến `4` riêng cho lưới bên trong `Fieldset`. Khi bỏ qua, `Fieldset` kế thừa số cột của `Section` hoặc `Form` chứa nó; trên màn hình nhỏ (`390 px`), mọi lưới tự thu về 1 cột.

```go check="NewFieldset,NewMoneyInput,NewNumberInput,Columns,Field"
tinoleaf.NewFieldset("Giá & Tồn kho").
	Columns(3).
	Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá bán").Required()).
	Field(tinoleaf.NewMoneyInput(&p.ComparePrice).Label("Giá so sánh")).
	Field(tinoleaf.NewNumberInput(&p.Stock).Label("Tồn kho").Min(0).Suffix("cái"))
```

### `Field` và `Section.Fieldset` {#field-va-section-fieldset}

`Fieldset.Field(..)` thêm từng trường theo thứ tự xuất hiện (hỗ trợ cả `.ColumnSpan(1..4)` và `.ColumnSpanFull()`). `Section.Fieldset(..)` chèn khung vào đúng thứ tự khai báo xen kẽ với các trường khác của `Section`; khi một `Section` có dùng `Fieldset`, lược đồ v1.3 phát `fields: []` và đặt thứ tự kết hợp trong `items`.

```go check="NewSection,NewFieldset,NewTextInput,Field,Fieldset"
tinoleaf.NewSection("Chi tiết").
	Field(tinoleaf.NewTextInput(&p.Name).Label("Tên")).
	Fieldset(tinoleaf.NewFieldset("Định danh").Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono()))
```

## Kiểm tra lúc khởi động {#kiem-tra-khoi-dong}

- `Fieldset.Columns(..)` ngoài `1..4` bị từ chối lúc khởi động.
- `Fieldset` không có trường nào hoặc có tiêu đề rỗng bị từ chối lúc khởi động.
- Trường bên trong `Fieldset` được phẳng hoá vào `compiledForm` để `_records` và `_options` đọc, ghi và kiểm tra phạm vi quan hệ như trường cấp gốc.

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_schema?page=products/create").
	AssertOK()
```

:::cards
- forms/tabs | Tabs | Kết hợp `NewFieldset` bên trong biểu mẫu nhiều tab ngang.
- forms/sections-and-layout | Khối và bố cục form | Tổng quan lưới 1–4 cột, `ColumnSpan` và quy tắc bố cục.
:::
