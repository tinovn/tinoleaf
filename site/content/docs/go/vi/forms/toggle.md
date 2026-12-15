---
title: Toggle
navTitle: Toggle
groupTitle: Trường nhập
description: Công tắc bật tắt kiểu boolean cho trường BoolValue trong Go, hiển thị hàng ngang nhãn bên trái và công tắc bên phải.
order: 40.4
---

`tinoleaf.NewToggle` nhận con trỏ trường `BoolValue` (`bool` hoặc `*bool`). Bộ hiển thị vẽ `FieldRow` ngang (nhãn và chú thích bên trái, công tắc `Switch` bên phải, chiếm trọn hàng) sao cho bấm vào nhãn cũng đổi trạng thái công tắc.

:::showcase field-toggle

## Cách dùng {#cach-dung}

```go check="NewToggle,Label,Hint,Default"
tinoleaf.NewToggle(&p.IsVisible).
	Label("Hiện trên cửa hàng").
	Hint("Tắt để tạm ẩn món bánh mà không xoá dữ liệu.").
	Default(true)
```

## Các tuỳ chọn {#tuy-chon}

### `NewToggle` {#new-toggle}

Khởi tạo công tắc gắn với địa chỉ trường `bool` hoặc `*bool` (truyền trường khác kiểu sẽ báo lỗi biên dịch Go).

```go check="NewToggle"
tinoleaf.NewToggle(&p.IsVisible)
```

### `Default` {#default}

Đặt giá trị boolean ban đầu (`true` hoặc `false`) trên trang tạo mới.

```go check="NewToggle,Default"
tinoleaf.NewToggle(&p.IsVisible).Default(true)
```

### `Label`, `Hint`, `Disabled`, `Required`, `Placeholder`, `ColumnSpanFull` {#common}

Cấu hình nhãn, chú thích phụ, trạng thái khoá chỉ đọc và cờ trải rộng cột.

```go check="NewToggle,Label,Hint,Disabled,Required,Placeholder,ColumnSpanFull"
tinoleaf.NewToggle(&p.IsVisible).
	Label("Mở bán").
	Hint("Áp dụng ngay khi lưu biểu mẫu.").
	ColumnSpanFull()
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,PatchJSON,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/products/1", map[string]any{
		"is_visible": false,
	}).
	AssertOK()
```

:::cards
- tables/toggle-column | ToggleColumn | Cột công tắc chỉ đọc trên bảng danh sách Go.
- tables/ternary-filter | TernaryFilter | Bộ lọc ba trạng thái Tất cả / Đúng / Sai cho trường boolean.
:::
