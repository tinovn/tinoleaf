---
title: BadgeColumn
navTitle: BadgeColumn
groupTitle: Cột bảng
description: Cột nhãn trạng thái ngữ nghĩa trong Go, ánh xạ giá trị chuỗi sang StatusBadge có chữ rõ ràng và 5 sắc thái schema.Color.
order: 50.4
---

`tinoleaf.NewBadgeColumn` ánh xạ giá trị trạng thái thô của bản ghi sang nhãn văn bản rõ nghĩa bên trong `StatusBadge` cùng 5 hằng số `schema.Color` (`ColorSuccess`, `ColorWarning`, `ColorDanger`, `ColorInfo`, `ColorNeutral`), đảm bảo trạng thái không bao giờ chỉ phân biệt qua màu sắc.

:::showcase column-badge

## Cách dùng {#cach-dung}

{{go-snippet:order-badge}}

## Các tuỳ chọn {#tuy-chon}

### `NewBadgeColumn` {#new-badge-column}

Khởi tạo cột nhãn trạng thái từ con trỏ trường trạng thái trên model.

```go check="NewBadgeColumn"
tinoleaf.NewBadgeColumn(&o.Status)
```

### `Option` {#option}

Đăng ký một ánh xạ `(giá_trị_thô, nhãn_hiển_thị, schema.Color)`. Gọi nối tiếp cho từng trạng thái của nghiệp vụ.

```go check="NewBadgeColumn,Option,ColorWarning,ColorInfo,ColorSuccess,ColorDanger,ColorNeutral"
tinoleaf.NewBadgeColumn(&o.Status).
	Option("new", "Chờ xử lý", schema.ColorWarning).
	Option("ship", "Đang giao", schema.ColorInfo).
	Option("paid", "Đã thanh toán", schema.ColorSuccess).
	Option("cancel", "Đã huỷ", schema.ColorDanger).
	Option("draft", "Nháp", schema.ColorNeutral)
```

### `Label`, `Sortable`, `HideBelow` {#common}

Đặt tiêu đề cột, bật sắp xếp theo trường gốc và ẩn dưới điểm ngắt màn hình.

```go check="NewBadgeColumn,Label,Sortable,HideBelow,BreakpointMd"
tinoleaf.NewBadgeColumn(&o.Status).
	Label("Trạng thái").
	Sortable().
	HideBelow(schema.BreakpointMd)
```

### `Editable` và `EditableOptions` {#editable}

Bật đổi trạng thái trực tiếp trong ô bằng hộp chọn trong `Popover`, kế thừa lựa chọn tĩnh từ trường `Select` hoặc `Radio` cùng tên trong `Resource.Form`. Dùng `.EditableOptions(..)` khi chỉ cho phép chuyển nhanh sang một tập con trạng thái hợp lệ.

```go check="NewBadgeColumn,Option,Editable,EditableOptions,Choice,ColorWarning,ColorInfo,ColorSuccess"
tinoleaf.NewBadgeColumn(&o.Status).
	Option("new", "Chờ xử lý", schema.ColorWarning).
	Option("ship", "Đang giao", schema.ColorInfo).
	Option("paid", "Đã thanh toán", schema.ColorSuccess).
	Editable()

tinoleaf.NewBadgeColumn(&o.Status).
	Option("new", "Chờ xử lý", schema.ColorWarning).
	Option("ship", "Đang giao", schema.ColorInfo).
	EditableOptions(
		schema.Choice{Value: "new", Label: "Chờ xử lý"},
		schema.Choice{Value: "ship", Label: "Đang giao"},
	)
```

### `Plain` {#plain}

Hiện nhãn thành chữ thường, không có nền và màu. Dùng cho loại, nhóm, chu kỳ, là những thứ không phải trạng thái. Bộ lọc, sửa tại chỗ và xuất CSV chạy như với nhãn. `BadgeEntry` có cùng tuỳ chọn.

```go check="NewBadgeColumn,Option,Plain,ColorNeutral"
tinoleaf.NewBadgeColumn(&p.Unit).
	Option("box", "Hộp", schema.ColorNeutral).
	Option("piece", "Cái", schema.ColorNeutral).
	Plain()
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/orders?filter[status]=new").
	AssertOK()
```

:::cards
- tables/inline-editing | Sửa trực tiếp trong ô | Đổi trạng thái ngay trên bảng với kiểm quyền từng dòng.
- tables/select-filter | SelectFilter | Kết hợp `NewSelectFilter(&o.Status).Chips()` để lọc nhanh theo trạng thái.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ 5 hằng số `schema.Color`.
:::
