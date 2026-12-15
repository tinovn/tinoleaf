---
title: BooleanEntry
navTitle: BooleanEntry
groupTitle: Mục xem chi tiết
description: Mục đúng/sai chỉ đọc cho trường BoolValue trong Go, hiển thị nhãn trạng thái Có/Không hoặc cặp nhãn nghiệp vụ tuỳ chỉnh.
order: 55.5
---

`tinoleaf.NewBooleanEntry` nhận con trỏ trường boolean (`BoolValue`: `bool` hoặc `*bool`) và hiển thị nhãn trạng thái chỉ đọc `StatusBadge` màu xanh (`ok`) khi đúng và trung tính (`off`) khi sai. Mặc định dùng chữ theo ngôn ngữ panel (`Có` / `Không` tiếng Việt, `Yes` / `No` tiếng Anh) và có thể thay bằng nhãn nghiệp vụ qua `.TrueLabel(..)` và `.FalseLabel(..)`.

:::showcase entry-boolean

## Cách dùng {#cach-dung}

```go check="NewInfolistSection,NewBooleanEntry,Entry,Label,TrueLabel,FalseLabel"
tinoleaf.NewInfolistSection("Trạng thái").
	Entry(
		tinoleaf.NewBooleanEntry(&p.IsVisible).
			Label("Hiển thị cửa hàng").
			TrueLabel("Đang hiện").
			FalseLabel("Đang ẩn"),
	)
```

## Các tuỳ chọn {#tuy-chon}

### `NewBooleanEntry` {#new-boolean-entry}

Khởi tạo mục boolean từ trường `BoolValue` (`bool` hoặc `*bool`). Truyền trường khác kiểu sẽ không biên dịch được ở bước `go build`.

```go check="NewBooleanEntry"
tinoleaf.NewBooleanEntry(&p.IsVisible)
```

### `TrueLabel` và `FalseLabel` {#nhan-tuy-chinh}

Đặt văn bản hiển thị tương ứng khi giá trị là `true` hoặc `false`. Bỏ trống để dùng cặp mặc định `Có` / `Không` (`Yes` / `No`).

```go check="NewBooleanEntry,TrueLabel,FalseLabel"
tinoleaf.NewBooleanEntry(&p.IsVisible).
	TrueLabel("Đang hiện").
	FalseLabel("Đang ẩn")
```

### `Label`, `ColumnSpanFull` {#common}

Đặt nhãn mục và cho phép chiếm trọn hàng ngang trong section nhiều cột.

```go check="NewBooleanEntry,Label,ColumnSpanFull"
tinoleaf.NewBooleanEntry(&p.IsVisible).
	Label("Cửa hàng").
	ColumnSpanFull()
```

:::cards
- tables/toggle-column | ToggleColumn | Cột công tắc chỉ đọc tương ứng trên bảng danh sách Go.
- forms/toggle | Toggle | Công tắc bật tắt tương ứng trên biểu mẫu Go.
:::
