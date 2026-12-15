---
title: CheckboxList
navTitle: CheckboxList
groupTitle: Trường nhập
description: Danh sách ô đánh dấu chọn nhiều trong Go xếp 1–3 cột, có mô tả phụ cho từng lựa chọn và nút chọn tất cả.
order: 40.82
---

`tinoleaf.NewCheckboxList` hiển thị toàn bộ lựa chọn ngay trên biểu mẫu để người dùng quét nhanh bằng mắt và chọn nhiều mục cùng lúc. Mặc định trường chiếm trọn hàng trong lưới form hai cột, hỗ trợ 1–3 cột đáp ứng, điều hướng phím mũi tên và nút "Chọn tất cả / Bỏ chọn tất cả".

:::showcase field-checkbox-list

## Cách dùng {#cach-dung}

```go check="NewCheckboxList,Label,OptionWithDescription,Columns,BulkToggleable,MinItems,MaxItems,Default"
channels := tinoleaf.NewCheckboxList(&p.Channels).
	Label("Kênh mở bán").
	OptionWithDescription("web", "Website cửa hàng", "Đặt giao tận nơi trong ngày").
	OptionWithDescription("pos", "Quầy tại tiệm", "Bán trực tiếp tại quầy").
	OptionWithDescription("delivery", "Ứng dụng giao hàng", "Đồng bộ thực đơn đối tác giao nhận").
	Columns(2).
	BulkToggleable().
	MinItems(1).
	MaxItems(3).
	Default("web", "pos")
```

## Các tuỳ chọn {#tuy-chon}

### `NewCheckboxList` {#new-checkbox-list}

Khởi tạo danh sách ô đánh dấu gắn với con trỏ trường thoả `StringListValue` (`[]string`, `*[]string`, `db.JSON[[]string]`, `*db.JSON[[]string]`).

```go check="NewCheckboxList"
tinoleaf.NewCheckboxList(&p.Channels)
```

### `Option`, `OptionWithDescription`, `Options`, `OptionsWithDescription` {#options}

Thêm từng lựa chọn không kèm hoặc có kèm mô tả phụ. Bước kiểm khởi động yêu cầu danh sách có ít nhất một lựa chọn.

```go check="NewCheckboxList,Option,OptionWithDescription"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Quầy tại tiệm")

tinoleaf.NewCheckboxList(&p.Channels).
	OptionWithDescription("web", "Website cửa hàng", "Đặt giao tận nơi trong ngày").
	OptionWithDescription("pos", "Quầy tại tiệm", "Bán trực tiếp tại quầy")
```

### `Columns` {#columns}

Chia danh sách thành `1`, `2` hoặc `3` cột trên màn hình rộng (tự xếp 1 cột trên điện thoại). Giá trị ngoài `1..=3` bị chặn lúc khởi động panel.

```go check="NewCheckboxList,Option,Columns"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Quầy tại tiệm").
	Columns(2)
```

### `BulkToggleable` {#bulk-toggleable}

Hiện nút "Chọn tất cả" / "Bỏ chọn tất cả" ngay phía trên danh sách.

```go check="NewCheckboxList,Option,BulkToggleable"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Quầy tại tiệm").
	BulkToggleable()
```

### `MinItems`, `MaxItems` và `Default` {#bounds}

Giới hạn số mục được đánh dấu trong khoảng `1..=100` và đặt giá trị chọn sẵn khi tạo mới.

```go check="NewCheckboxList,Option,MinItems,MaxItems,Default"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Quầy tại tiệm").
	MinItems(1).
	MaxItems(2).
	Default("web")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu Go.

```go check="NewCheckboxList,Option,Label,Required,Disabled,Hint,ColumnSpanFull"
tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Quầy tại tiệm").
	Label("Kênh mở bán").
	Hint("Chọn ít nhất một kênh để khách đặt mua.").
	Required().
	ColumnSpanFull()
```

## Kiểm thử {#kiem-thu}

Khởi tạo trường `NewCheckboxList` với tuỳ chọn cột và nút chọn tất cả:

```go check="NewCheckboxList,Option,Columns,BulkToggleable"
field := tinoleaf.NewCheckboxList(&p.Channels).
	Option("web", "Website").
	Option("pos", "Quầy tại tiệm").
	Columns(2).
	BulkToggleable()
```

:::cards
- forms/multi-select | MultiSelect | Ô chọn nhiều gọn hơn khi có nhiều lựa chọn hoặc cần tìm kiếm.
- forms/radio | Radio | Chọn duy nhất một giá trị dạng danh sách hoặc thẻ RadioCards.
:::
