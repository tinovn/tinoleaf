---
title: BadgeEntry
navTitle: BadgeEntry
groupTitle: Mục xem chi tiết
description: Mục nhãn trạng thái ngữ nghĩa trong Go, ánh xạ giá trị chuỗi sang StatusBadge có chữ rõ nghĩa và 5 sắc thái schema.Color.
order: 55.4
---

`tinoleaf.NewBadgeEntry` ánh xạ giá trị trạng thái thô của bản ghi sang nhãn văn bản rõ nghĩa bên trong `StatusBadge` cùng năm màu ngữ nghĩa `schema.Color` (`ColorSuccess`, `ColorWarning`, `ColorDanger`, `ColorInfo`, `ColorNeutral`). Giá trị chưa khai báo tự lùi về nhãn trung tính với văn bản gốc, còn `null` hiển thị `—`.

:::showcase entry-badge

## Cách dùng {#cach-dung}

```go check="NewBadgeEntry,Label,Option,ColorWarning,ColorInfo,ColorSuccess,ColorDanger,ColorNeutral"
tinoleaf.NewBadgeEntry(&o.Status).
	Label("Trạng thái").
	Option("new", "Chờ xử lý", schema.ColorWarning).
	Option("ship", "Đang giao", schema.ColorInfo).
	Option("done", "Hoàn tất", schema.ColorSuccess).
	Option("cancel", "Đã huỷ", schema.ColorDanger).
	Option("draft", "Nháp", schema.ColorNeutral)
```

## Các tuỳ chọn {#tuy-chon}

### `NewBadgeEntry` {#new-badge-entry}

Khởi tạo mục nhãn trạng thái từ bất kỳ con trỏ trường nào trên model; giá trị được so khớp dạng chuỗi với danh sách `Option`.

```go check="NewBadgeEntry"
tinoleaf.NewBadgeEntry(&o.Status)
```

### `Option` {#option}

Đăng ký một ánh xạ `(giá_trị_thô, nhãn_hiển_thị, schema.Color)`. Gọi nối tiếp cho từng trạng thái nghiệp vụ.

```go check="NewBadgeEntry,Option,ColorWarning,ColorSuccess"
tinoleaf.NewBadgeEntry(&o.Status).
	Option("new", "Chờ xử lý", schema.ColorWarning).
	Option("done", "Hoàn tất", schema.ColorSuccess)
```

### `Label`, `ColumnSpanFull` {#common}

Đặt nhãn hiển thị của mục và tuỳ chọn chiếm trọn hàng trong section nhiều cột.

```go check="NewBadgeEntry,Label,ColumnSpanFull"
tinoleaf.NewBadgeEntry(&o.Status).
	Label("Trạng thái").
	ColumnSpanFull()
```

:::cards
- tables/badge-column | BadgeColumn | Cột nhãn trạng thái tương ứng trên bảng danh sách Go.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ năm sắc thái `schema.Color`.
:::
