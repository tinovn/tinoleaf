---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Cột bảng
description: Cột công tắc căn giữa, chỉ đọc trừ khi bật sửa, cho trường BoolValue trong Go, gắn nhãn trợ năng Có/Không rõ ràng.
order: 50.5
---

`tinoleaf.NewToggleColumn` nhận con trỏ trường `BoolValue` (`bool` hoặc `*bool`) và vẽ một công tắc `Switch` ở chế độ chỉ đọc căn giữa cột, kèm nhãn trợ năng `"<Tên cột>: Có"` hoặc `"<Tên cột>: Không"`. Gọi `.Editable()` thì người dùng bấm được công tắc ngay trên bảng.

:::showcase column-toggle

## Cách dùng {#cach-dung}

```go check="NewToggleColumn,Label,Sortable"
tinoleaf.NewToggleColumn(&p.IsVisible).
	Label("Hiện").
	Sortable()
```

## Các tuỳ chọn {#tuy-chon}

### `NewToggleColumn` {#new-toggle-column}

Khởi tạo cột công tắc chỉ đọc từ con trỏ trường `bool` hoặc `*bool`.

```go check="NewToggleColumn"
tinoleaf.NewToggleColumn(&p.IsVisible)
```

### `Label` {#label}

Đặt tiêu đề cột trên đầu bảng và tiền tố nhãn trợ năng.

```go check="NewToggleColumn,Label"
tinoleaf.NewToggleColumn(&p.IsVisible).Label("Hiện")
```

### `Sortable` {#sortable}

Cho phép sắp xếp tăng/giảm theo giá trị boolean.

```go check="NewToggleColumn,Sortable"
tinoleaf.NewToggleColumn(&p.IsVisible).Sortable()
```

### `HideBelow` {#hide-below}

Ẩn cột dưới `schema.BreakpointMd` (`768 px`), `schema.BreakpointLg` (`1024 px`) hoặc `schema.BreakpointXl` (`1280 px`).

```go check="NewToggleColumn,HideBelow,BreakpointMd"
tinoleaf.NewToggleColumn(&p.IsVisible).HideBelow(schema.BreakpointMd)
```

### `Editable` {#editable}

Cho người dùng bấm công tắc ngay trên bảng. Giá trị được lưu liền qua cùng yêu cầu `_cell` và cùng các bước kiểm như [sửa trực tiếp trong ô](tables/inline-editing), không mở hộp thoại.

```go check="NewToggleColumn,Editable"
tinoleaf.NewToggleColumn(&p.IsVisible).Editable()
```

- Form phải có trường `Toggle` cùng tên; loại trường khác thì ứng dụng không khởi động.
- Trong lúc lưu, công tắc bị khoá. Máy chủ từ chối thì công tắc về trạng thái cũ và có thông báo nêu lý do.
- Dòng người dùng không được sửa, và dòng bị `DisabledWhen` hoặc `VisibleWhen` của form khoá trường đó, vẫn là công tắc chỉ xem.

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?filter[is_visible]=true").
	AssertOK()
```

:::cards
- forms/toggle | Toggle | Công tắc chỉnh sửa trạng thái trên biểu mẫu Go.
- tables/ternary-filter | TernaryFilter | Bộ lọc ba trạng thái cho trường boolean.
:::
