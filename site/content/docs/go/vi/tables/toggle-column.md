---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Cột bảng
description: Cột công tắc chỉ đọc căn giữa cho trường BoolValue trong Go, gắn nhãn trợ năng Có/Không rõ ràng.
order: 50.5
---

`tinoleaf.NewToggleColumn` nhận con trỏ trường `BoolValue` (`bool` hoặc `*bool`) và vẽ một công tắc `Switch` ở chế độ chỉ đọc căn giữa cột, kèm nhãn trợ năng `"<Tên cột>: Có"` hoặc `"<Tên cột>: Không"`.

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

Ẩn cột dưới `schema.BreakpointMd` (`768 px`) hoặc `schema.BreakpointLg` (`1024 px`).

```go check="NewToggleColumn,HideBelow,BreakpointMd"
tinoleaf.NewToggleColumn(&p.IsVisible).HideBelow(schema.BreakpointMd)
```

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
