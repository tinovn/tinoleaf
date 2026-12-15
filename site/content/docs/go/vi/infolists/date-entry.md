---
title: DateEntry
navTitle: DateEntry
groupTitle: Mục xem chi tiết
description: Mục ngày và ngày giờ chỉ đọc cho trường TemporalValue trong Go, tự suy định dạng theo kiểu trường và hiển thị thẻ <time> theo múi giờ panel.
order: 55.6
---

`tinoleaf.NewDateEntry` nhận con trỏ trường thời gian (`TemporalValue`: `date.Date`, `*date.Date`, `time.Time` hoặc `*time.Time`) và tự suy ra `format: "date"` hay `format: "datetime"` theo kiểu Go. Bộ hiển thị vẽ thẻ ngữ nghĩa `<time dateTime="...">` theo ngôn ngữ và múi giờ của panel (`14/12/2026 09:30` tiếng Việt, `14 Dec 2026, 09:30` tiếng Anh).

:::showcase entry-date

## Cách dùng {#cach-dung}

```go check="NewInfolistSection,NewDateEntry,Entry,Label,ColumnSpanFull"
tinoleaf.NewInfolistSection("Thông tin đơn hàng").
	Entry(tinoleaf.NewDateEntry(&o.PlacedAt).Label("Đặt lúc").ColumnSpanFull())
```

## Các tuỳ chọn {#tuy-chon}

### `NewDateEntry` {#new-date-entry}

Khởi tạo mục thời gian từ `date.Date` (phát `format: "date"`) hoặc `time.Time` (phát `format: "datetime"`). Không cần truyền chuỗi định dạng bằng tay.

```go check="NewDateEntry"
tinoleaf.NewDateEntry(&o.PlacedAt)
```

### `Label` {#label}

Đặt nhãn hiển thị của mục thời gian.

```go check="NewDateEntry,Label"
tinoleaf.NewDateEntry(&o.PlacedAt).Label("Đặt lúc")
```

### `ColumnSpanFull` {#column-span-full}

Cho mục chiếm trọn một hàng trong section nhiều cột.

```go check="NewDateEntry,ColumnSpanFull"
tinoleaf.NewDateEntry(&o.PlacedAt).ColumnSpanFull()
```

:::cards
- tables/date-column | DateColumn | Cột ngày và ngày giờ tương ứng trên bảng danh sách Go.
- forms/date-time-picker | DateTimePicker | Ô chọn ngày giờ RFC 3339 theo múi giờ panel.
:::
