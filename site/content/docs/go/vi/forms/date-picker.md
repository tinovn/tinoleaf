---
title: DatePicker
navTitle: DatePicker
groupTitle: Trường nhập
description: Ô chọn ngày lịch chuẩn YYYY-MM-DD cho trường DateValue (date.Date) trong Go, không bị dịch chuyển theo múi giờ trình duyệt.
order: 40.7
---

`tinoleaf.NewDatePicker` nhận con trỏ trường `DateValue` (`date.Date` hoặc `*date.Date` của Laravel Go). Giá trị trao đổi trong JSON `schema/v1` luôn là chuỗi `YYYY-MM-DD` (hoặc `null` khi xoá trống).

:::showcase field-date

## Cách dùng {#cach-dung}

```go check="NewDatePicker,Label,Hint,Required"
tinoleaf.NewDatePicker(&promo.StartsOn).
	Label("Ngày bắt đầu").
	Hint("Tính trọn ngày theo lịch cửa hàng.").
	Required()
```

## Các tuỳ chọn {#tuy-chon}

### `NewDatePicker` {#new-date-picker}

Khởi tạo ô chọn ngày từ con trỏ trường `date.Date` hoặc `*date.Date` (truyền `time.Time` sẽ báo lỗi biên dịch để buộc dùng `NewDateTimePicker`).

```go check="NewDatePicker"
tinoleaf.NewDatePicker(&promo.StartsOn)
```

### `Label`, `Required`, `Disabled` {#state}

Đặt nhãn hiển thị, đánh dấu bắt buộc hoặc khoá chỉ đọc.

```go check="NewDatePicker,Label,Required,Disabled"
tinoleaf.NewDatePicker(&promo.StartsOn).Label("Ngày áp dụng").Required()
tinoleaf.NewDatePicker(&promo.EndsOn).Disabled()
```

### `Hint`, `Placeholder`, `ColumnSpanFull` {#assist}

Gắn chú thích trợ năng, gợi ý và cờ trải rộng toàn hàng.

```go check="NewDatePicker,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewDatePicker(&promo.StartsOn).
	Placeholder("YYYY-MM-DD").
	Hint("Định dạng chuẩn ISO 8601.").
	ColumnSpanFull()
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,PatchJSON,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/promotions/1", map[string]any{
		"starts_on": "2026-12-20",
	}).
	AssertOK()
```

:::cards
- forms/date-time-picker | DateTimePicker | Ô chọn ngày kèm giờ phút theo múi giờ panel.
- tables/date-column | DateColumn | Cột hiển thị ngày `15/12/2026` trên bảng danh sách Go.
:::
