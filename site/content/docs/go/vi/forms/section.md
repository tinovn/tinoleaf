---
title: Section
navTitle: Section
groupTitle: Bố cục
description: Thẻ gom nhóm các trường biểu mẫu trong Go, hỗ trợ tiêu đề, dòng mô tả phụ và bố cục hai cột chính / phụ (.Aside()).
order: 40.9
---

`tinoleaf.NewSection` gom các trường nhập liệu liên quan vào chung một thẻ `Card` (bên trong tự chia lưới `FormGrid` 2 cột trên màn hình từ `768 px`). Khi kết hợp `tinoleaf.NewForm().Columns(2)` với các khu gắn `.Aside()`, bộ hiển thị xếp cột chính rộng bên trái và cột phụ hẹp bên phải.

:::showcase layout-section

## Cách dùng {#cach-dung}

{{go-snippet:product-form}}

## Các tuỳ chọn {#tuy-chon}

### `NewSection` {#new-section}

Khởi tạo thẻ khu vực có tiêu đề; truyền chuỗi rỗng `tinoleaf.NewSection("")` để tạo khu không có tiêu đề.

```go check="NewSection"
main := tinoleaf.NewSection("Thông tin sản phẩm")
plain := tinoleaf.NewSection("")
```

### `Description` {#description}

Thêm dòng giải thích ngắn ngay bên dưới tiêu đề của thẻ `Section`.

```go check="NewSection,Description"
tinoleaf.NewSection("Thông tin sản phẩm").
	Description("Tên, mã SKU và mô tả hiển thị trên cửa hàng.")
```

### `Aside` {#aside}

Đưa thẻ `Section` sang cột phụ bên phải khi biểu mẫu bật `.Columns(2)`.

```go check="NewSection,Aside"
tinoleaf.NewSection("Giá & tồn kho").Aside()
```

### `Field` {#field}

Thêm một trường nhập liệu vào cuối `Section` theo đúng thứ tự xuất hiện.

```go check="NewSection,Field,NewTextInput"
tinoleaf.NewSection("Thông tin").Field(tinoleaf.NewTextInput(&p.Name))
```

### `Form.Columns` và `Form.Section` {#form-columns}

`Form.Columns` nhận `1` (mặc định) hoặc `2` (bước khởi động từ chối giá trị ngoài `{1, 2}`). `Form.Section` nối từng `Section` vào biểu mẫu.

```go check="NewForm,NewSection,Columns,Section,Aside"
tinoleaf.NewForm().
	Columns(2).
	Section(tinoleaf.NewSection("Chính")).
	Section(tinoleaf.NewSection("Phụ").Aside())
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_schema?page=products/create").
	AssertOK()
```

:::cards
- forms/sections-and-layout | Khối và bố cục form | Hướng dẫn chi tiết quy tắc lưới 1–2 cột và trường tự trải rộng.
- forms/text-input | TextInput | Bắt đầu thêm trường nhập liệu vào bên trong `NewSection`.
:::
