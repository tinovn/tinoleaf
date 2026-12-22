---
title: Textarea
navTitle: Textarea
groupTitle: Trường nhập
description: Ô nhập văn bản nhiều dòng tự trải rộng trọn hàng trong Go, tích hợp bộ đếm ký tự trực tiếp khi khai báo MaxLength.
order: 40.2
---

`tinoleaf.NewTextarea` nhận con trỏ trường `TextValue` (`string` hoặc `*string`), luôn chiếm trọn hàng trong `FormGrid` và tự động hiện bộ đếm ký tự trực tiếp khi gắn `.MaxLength(..)`.

:::showcase field-textarea

## Cách dùng {#cach-dung}

```go check="NewTextarea,Label,Placeholder,Hint,Rows,MaxLength"
tinoleaf.NewTextarea(&p.Description).
	Label("Mô tả sản phẩm").
	Placeholder("Nguyên liệu, hương vị và hướng dẫn bảo quản...").
	Hint("Hiển thị ở trang chi tiết món bánh.").
	Rows(4).
	MaxLength(10_000)
```

## Các tuỳ chọn {#tuy-chon}

### `NewTextarea` {#new-textarea}

Khởi tạo ô văn bản nhiều dòng gắn với địa chỉ trường `string` hoặc `*string`.

```go check="NewTextarea"
tinoleaf.NewTextarea(&p.Description)
```

### `Label`, `Required`, `Disabled` {#state}

Đặt nhãn hiển thị, đánh dấu bắt buộc hoặc khoá không cho chỉnh sửa.

```go check="NewTextarea,Label,Required,Disabled"
tinoleaf.NewTextarea(&o.Note).Label("Ghi chú đơn hàng").Required()
tinoleaf.NewTextarea(&o.Note).Disabled()
```

### `Hint`, `Placeholder`, `ColumnSpanFull` {#assist}

Gắn chú thích trợ năng, gợi ý mờ khi trống và cờ trải rộng toàn hàng.

```go check="NewTextarea,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewTextarea(&p.Description).
	Placeholder("Nhập mô tả...").
	Hint("Tối đa 500 ký tự.").
	ColumnSpanFull()
```

### `Rows` {#rows}

Đặt số dòng hiển thị mặc định của vùng nhập (mặc định `4`).

```go check="NewTextarea,Rows"
tinoleaf.NewTextarea(&p.Description).Rows(6)
```

### `MaxLength` và `CharacterCount` {#max-length}

Giới hạn số ký tự Unicode tối đa và bật sẵn bộ đếm `{đã gõ} / {tối đa}` theo mã điểm Unicode. Gọi `.CharacterCount(false)` nếu muốn ẩn bộ đếm:

```go check="NewTextarea,MaxLength,CharacterCount"
tinoleaf.NewTextarea(&p.Description).MaxLength(500)
tinoleaf.NewTextarea(&o.Note).MaxLength(300).CharacterCount(false)
```

### `Default` {#default}

Điền sẵn nội dung khởi tạo trên biểu mẫu tạo mới.

```go check="NewTextarea,Default"
tinoleaf.NewTextarea(&o.Note).Default("Giao giờ hành chính.")
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,PatchJSON,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/products/1", map[string]any{
		"description": "Bánh nướng mới trong ngày.",
	}).
	AssertOK()
```

:::cards
- forms/text-input | TextInput | Ô chữ một dòng cho tên, email, SKU và đường dẫn.
- forms/section | Section | Gom `NewTextInput` và `NewTextarea` vào khu chính của biểu mẫu.
:::
