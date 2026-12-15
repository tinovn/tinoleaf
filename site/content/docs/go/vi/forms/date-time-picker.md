---
title: DateTimePicker
navTitle: DateTimePicker
groupTitle: Trường nhập
description: Ô chọn ngày giờ cho trường DateTimeValue (time.Time) trong Go, hiển thị theo múi giờ panel và gửi chuỗi RFC 3339 có độ lệch múi giờ.
order: 40.8
---

`tinoleaf.NewDateTimePicker` nhận con trỏ trường `DateTimeValue` (`time.Time` hoặc `*time.Time`). Bộ hiển thị trình bày giờ địa phương theo `Panel.Timezone` (mặc định `Asia/Ho_Chi_Minh`) và gửi lên máy chủ chuỗi RFC 3339 kèm độ lệch (`"2026-12-15T09:30:00+07:00"`), không phụ thuộc múi giờ máy tính của quản trị viên.

:::showcase field-datetime

## Cách dùng {#cach-dung}

```go check="NewDateTimePicker,Label,Hint,Required"
tinoleaf.NewDateTimePicker(&o.PlacedAt).
	Label("Thời điểm đặt đơn").
	Hint("Tính theo giờ Việt Nam (Asia/Ho_Chi_Minh).").
	Required()
```

## Các tuỳ chọn {#tuy-chon}

### `NewDateTimePicker` {#new-date-time-picker}

Khởi tạo ô ngày giờ từ con trỏ trường `time.Time` hoặc `*time.Time`.

```go check="NewDateTimePicker"
tinoleaf.NewDateTimePicker(&o.PlacedAt)
```

### `Label`, `Required`, `Disabled` {#state}

Đặt nhãn hiển thị, đánh dấu bắt buộc hoặc khoá chỉ đọc.

```go check="NewDateTimePicker,Label,Required,Disabled"
tinoleaf.NewDateTimePicker(&o.PlacedAt).Label("Giờ tạo đơn").Required()
tinoleaf.NewDateTimePicker(&o.PlacedAt).Disabled()
```

### `Hint`, `Placeholder`, `ColumnSpanFull` {#assist}

Gắn chú thích trợ năng, gợi ý và cờ trải rộng toàn hàng.

```go check="NewDateTimePicker,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewDateTimePicker(&o.PlacedAt).
	Hint("Hiển thị theo múi giờ cấu hình trên Panel.").
	ColumnSpanFull()
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,PatchJSON,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/orders/1", map[string]any{
		"placed_at": "2026-12-15T09:30:00+07:00",
	}).
	AssertOK()
```

:::cards
- forms/date-picker | DatePicker | Ô chọn ngày lịch không giờ phút.
- core-concepts/localization-and-money | Tiếng Việt, tiền VND và múi giờ | Cách `Panel.Timezone` điều phối hiển thị ngày giờ.
:::
