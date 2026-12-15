---
title: TagsInput
navTitle: TagsInput
groupTitle: Trường nhập
description: Ô nhập thẻ tự do trong Go kèm dải chip gợi ý ChipSelect, an toàn bộ gõ tiếng Việt IME và giới hạn số lượng/độ dài thẻ.
order: 40.84
---

`tinoleaf.NewTagsInput` lưu danh sách chuỗi tự do trên cột JSON (`db.JSON[[]string]` hoặc `[]string`). Người dùng có thể bấm chọn nhanh từ dải chip gợi ý (`ChipSelect`) hoặc gõ thêm thẻ mới rồi nhấn `Enter` hay dấu phẩy `,` (chặn chốt sớm khi bộ gõ tiếng Việt IME đang tổ hợp dấu), nhấn `Backspace` để gỡ thẻ cuối.

:::showcase field-tags

## Cách dùng {#cach-dung}

```go check="NewTagsInput,Label,Suggestions,MaxItems,MaxTagLength,Default"
options := tinoleaf.NewTagsInput(&p.Options).
	Label("Tuỳ chọn kèm theo").
	Suggestions("Ghi chữ", "Nến", "Hộp quà", "Giao nhanh").
	MaxItems(6).
	MaxTagLength(32).
	Default("Ghi chữ", "Nến")
```

## Các tuỳ chọn {#tuy-chon}

### `NewTagsInput` {#new-tags-input}

Khởi tạo ô nhập thẻ gắn với con trỏ trường thoả `StringListValue` (`[]string`, `*[]string`, `db.JSON[[]string]`, `*db.JSON[[]string]`).

```go check="NewTagsInput"
tinoleaf.NewTagsInput(&p.Options)
```

### `Suggestions` {#suggestions}

Khai báo các gợi ý hiển thị thành dải chip `ChipSelect` ngay bên dưới ô nhập để bật/tắt nhanh mà vẫn giữ nguyên các thẻ tự gõ.

```go check="NewTagsInput,Suggestions"
tinoleaf.NewTagsInput(&p.Options).Suggestions("Ghi chữ", "Nến", "Hộp quà", "Giao nhanh")
```

### `MaxItems` và `MaxTagLength` {#bounds}

Giới hạn tối đa số thẻ (`1..=100`) và độ dài ký tự Unicode tối đa của từng thẻ (`>= 1`). Giữ đồng bộ với luật kiểm tra `rule.Max(..)` và `rule.Each(..)` trong `Rules()`.

```go check="NewTagsInput,MaxItems,MaxTagLength"
tinoleaf.NewTagsInput(&p.Options).MaxItems(6).MaxTagLength(32)
```

### `Default` {#default}

Đặt danh sách thẻ khởi tạo trên trang tạo mới.

```go check="NewTagsInput,Default"
tinoleaf.NewTagsInput(&p.Options).Default("Ghi chữ", "Nến")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu Go (`NewTagsInput` tự động chiếm trọn hàng trong form hai cột).

```go check="NewTagsInput,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewTagsInput(&p.Options).
	Label("Tuỳ chọn kèm theo").
	Placeholder("Nhập tuỳ chọn rồi nhấn Enter").
	Hint("Tối đa 6 thẻ, mỗi thẻ không quá 32 ký tự.").
	Required().
	ColumnSpanFull()
```

## Kiểm thử {#kiem-thu}

Kiểm tra ràng buộc số thẻ và độ dài từng thẻ bằng hàm dùng chung:

```go check="ValidateStringList"
err := tinoleaf.ValidateStringList([]string{"Ghi chữ", "Đá khô"}, 0, 6, 32)
```

:::cards
- forms/multi-select | MultiSelect | Khi giá trị phải nằm trong danh sách cố định hoặc bảng quan hệ.
- forms/validation | Kiểm tra dữ liệu | Đồng bộ luật kiểm tra mảng với `validation.For` trên máy chủ.
:::
