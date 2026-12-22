---
title: TextInput
navTitle: TextInput
groupTitle: Trường nhập
description: Ô nhập chữ một dòng có kiểm kiểu cho trường TextValue trong Go, hỗ trợ email, số điện thoại, URL, chữ đơn cách, giới hạn ký tự và hậu tố đơn vị.
order: 40.1
---

`tinoleaf.NewTextInput` nhận con trỏ tới bất kỳ trường struct nào thoả `TextValue` (`string` hoặc `*string`). Trên trình duyệt, bộ hiển thị vẽ điều khiển `TextInput` của Tino Design System v2; chuỗi rỗng gửi lên thành `null` để luật `Rules` ở máy chủ kiểm tra rõ ràng.

:::showcase field-text

## Cách dùng {#cach-dung}

```go check="NewForm,NewSection,NewTextInput,Label,Placeholder,Required,MaxLength,Mono,Hint"
tinoleaf.NewForm().Section(
	tinoleaf.NewSection("Thông tin cơ bản").
		Field(
			tinoleaf.NewTextInput(&p.Name).
				Label("Tên sản phẩm").
				Placeholder("Nhập tên bánh").
				Required().
				MaxLength(160),
		).
		Field(
			tinoleaf.NewTextInput(&p.SKU).
				Label("SKU").
				Mono().
				Hint("Mã viết hoa không khoảng trắng, tối đa 40 ký tự.").
				Required().
				MaxLength(40),
		),
)
```

## Các tuỳ chọn {#tuy-chon}

### `NewTextInput` {#new-text-input}

Khởi tạo ô chữ gắn với địa chỉ trường `string` hoặc `*string` trên bản ghi mẫu `p`.

```go check="NewTextInput"
tinoleaf.NewTextInput(&p.Name)
```

### `Label` {#label}

Đặt nhãn hiển thị phía trên ô nhập và tên trợ năng `aria-label`.

```go check="NewTextInput,Label"
tinoleaf.NewTextInput(&p.Name).Label("Tên sản phẩm")
```

### `Required` {#required}

Đánh dấu bắt buộc trên giao diện (`aria-required="true"`). Kết hợp với `.Required()` trong `Rules` của struct input.

```go check="NewTextInput,Required"
tinoleaf.NewTextInput(&p.Name).Required()
```

### `Disabled` {#disabled}

Khoá ô nhập trên trình duyệt; đồng thời bỏ trường khỏi struct cập nhật để không nhận dữ liệu qua HTTP.

```go check="NewTextInput,Disabled"
tinoleaf.NewTextInput(&p.SKU).Disabled()
```

### `Hint` {#hint}

Hiển thị chú thích hướng dẫn bên dưới ô nhập, gắn qua `aria-describedby`.

```go check="NewTextInput,Hint"
tinoleaf.NewTextInput(&p.SKU).Hint("Định dạng BK-XXXX, giữ cố định sau khi mở bán.")
```

### `Placeholder` {#placeholder}

Đặt chữ gợi ý mờ khi ô đang để trống.

```go check="NewTextInput,Placeholder"
tinoleaf.NewTextInput(&p.Name).Placeholder("Ví dụ: Bánh kem dâu 20 cm")
```

### `ColumnSpanFull` {#column-span-full}

Cho trường trải rộng hết hai cột trong lưới `FormGrid` của `Section`.

```go check="NewTextInput,ColumnSpanFull"
tinoleaf.NewTextInput(&p.Name).ColumnSpanFull()
```

### `Email`, `Tel`, `URL` {#input-modes}

Đổi kiểu ô HTML sang `email`, `tel` hoặc `url` (riêng `URL()` tự trải rộng hết chiều ngang lưới).

```go check="NewTextInput,Email,Tel,URL"
email := tinoleaf.NewTextInput(&c.Email).Email()
phone := tinoleaf.NewTextInput(&c.Phone).Tel()
website := tinoleaf.NewTextInput(&c.Website).URL()
```

### `MaxLength` và `CharacterCount` {#max-length}

Giới hạn số ký tự Unicode tối đa và tự động hiển thị bộ đếm trực tiếp `{đã gõ} / {tối đa}` ở góc trên bên phải trường (chuyển màu cảnh báo khi vượt ngưỡng mà không cắt cụt chuỗi vừa dán để người dùng tiện sửa lại). Gọi `.CharacterCount(false)` khi muốn ẩn bộ đếm:

```go check="NewTextInput,MaxLength,CharacterCount"
tinoleaf.NewTextInput(&p.Name).MaxLength(120)
tinoleaf.NewTextInput(&p.SKU).MaxLength(40).CharacterCount(false)
```

### `Mono` {#mono}

Hiển thị nội dung bằng phông đơn cách `JetBrains Mono`.

```go check="NewTextInput,Mono"
tinoleaf.NewTextInput(&p.SKU).Mono()
```

### `Suffix` {#suffix}

Đặt đơn vị hoặc hậu tố cố định ở mép phải ô nhập.

```go check="NewTextInput,Suffix"
tinoleaf.NewTextInput(&cat.Slug).Suffix(".vn")
```

### `Default` {#default}

Điền sẵn chuỗi khởi tạo khi mở trang tạo mới `{path}/{slug}/create`.

```go check="NewTextInput,Default"
tinoleaf.NewTextInput(&p.SKU).Default("BK-")
```

## Kiểm thử {#kiem-thu}

Kiểm tra schema biểu mẫu và lỗi `422` theo từng trường bằng `tests.New(t)`:

```go check="ActingAs,Get,PostJSON,AssertOK,AssertStatus"
admin := client.ActingAs(adminUser)
admin.Get("/admin/_schema?page=products/create").AssertOK()
admin.PostJSON("/admin/_records/products", map[string]any{
	"name": "",
	"sku":  "BK-0142",
}).AssertStatus(422)
```

:::cards
- forms/textarea | Textarea | Ô nhập văn bản nhiều dòng kèm bộ đếm ký tự.
- forms/validation | Kiểm tra dữ liệu | Khai báo `validation.For` trên `CreateWith` và `UpdateWith`.
:::
