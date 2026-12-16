---
title: TernaryFilter
navTitle: TernaryFilter
groupTitle: Bộ lọc
description: Bộ lọc ba trạng thái (Tất cả, Đúng, Sai) cho trường BoolValue trong Go với nhãn hiển thị tuỳ biến.
order: 50.8
---

`tinoleaf.NewTernaryFilter` nhận con trỏ trường `BoolValue` (`bool` hoặc `*bool`), chuyển giữa ba trạng thái: không lọc (rỗng), `"true"` hoặc `"false"` (giá trị khác bị từ chối với mã `422`).

:::showcase filter-ternary

## Cách dùng {#cach-dung}

```go check="NewTernaryFilter,Label,TrueLabel,FalseLabel"
tinoleaf.NewTernaryFilter(&p.IsVisible).
	Label("Trên cửa hàng").
	TrueLabel("Đang hiện").
	FalseLabel("Đang ẩn")
```

## Các tuỳ chọn {#tuy-chon}

### `NewTernaryFilter` {#new-ternary-filter}

Khởi tạo bộ lọc ba trạng thái từ con trỏ trường `bool` hoặc `*bool`.

```go check="NewTernaryFilter"
tinoleaf.NewTernaryFilter(&p.IsVisible)
```

### `Label` {#label}

Đặt tiêu đề của bộ lọc trên thanh `FilterBar`.

```go check="NewTernaryFilter,Label"
tinoleaf.NewTernaryFilter(&p.IsVisible).Label("Trên cửa hàng")
```

### `TrueLabel` và `FalseLabel` {#custom-labels}

Đổi nhãn mặc định `"Có"` / `"Không"` sang cụm từ sát nghĩa nghiệp vụ.

```go check="NewTernaryFilter,TrueLabel,FalseLabel"
tinoleaf.NewTernaryFilter(&p.IsVisible).
	TrueLabel("Đang hiện").
	FalseLabel("Đang ẩn")
```

### `Default` {#default}

Đặt trạng thái mặc định (`true` hoặc `false`) mà renderer áp qua URL khi người dùng mở bảng lần đầu chưa có `filter[<tên>]`. Máy chủ **không** tự áp mặc định; tham số rỗng `?filter[<tên>]=` được bỏ qua (không lọc, trả `200` trên cả `_rows` lẫn `_export`).

{{go-snippet:stock-filter-default}}

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK,AssertStatus"
admin := client.ActingAs(adminUser)
admin.Get("/admin/_rows/products?filter[is_visible]=false").AssertOK()
admin.Get("/admin/_rows/products?filter[is_visible]=").AssertOK()
admin.Get("/admin/_rows/products?filter[is_visible]=invalid").AssertStatus(422)
```

:::cards
- tables/select-filter | SelectFilter | Bộ lọc theo danh sách lựa chọn hoặc quan hệ `belongs_to`.
- tables/toggle-column | ToggleColumn | Cột công tắc chỉ đọc hiển thị giá trị boolean trên bảng Go.
:::
