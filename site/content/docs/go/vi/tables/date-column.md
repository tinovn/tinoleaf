---
title: DateColumn
navTitle: DateColumn
groupTitle: Cột bảng
description: Cột ngày và ngày giờ cho trường TemporalValue trong Go, tự chọn định dạng theo kiểu trường và hiển thị trong thẻ <time> theo múi giờ panel.
order: 50.6
---

`tinoleaf.NewDateColumn` nhận con trỏ trường `TemporalValue` (`date.Date`, `*date.Date`, `time.Time` hoặc `*time.Time`) và tự chọn định dạng `date` hay `datetime` ngay lúc biên dịch. Bộ hiển thị vẽ thẻ `<time dateTime="...">` theo ngôn ngữ và múi giờ của panel (`14/12/2026 09:12` tiếng Việt, `14 Dec 2026, 09:12` tiếng Anh).

:::showcase column-date

## Cách dùng {#cach-dung}

```go check="NewDateColumn,Label,Sortable,HideBelow,BreakpointMd"
tinoleaf.NewDateColumn(&o.PlacedAt).
	Label("Đặt lúc").
	Sortable().
	HideBelow(schema.BreakpointMd)
```

## Các tuỳ chọn {#tuy-chon}

### `NewDateColumn` {#new-date-column}

Khởi tạo cột thời gian từ con trỏ trường `date.Date` (`format: "date"`) hoặc `time.Time` (`format: "datetime"`).

```go check="NewDateColumn"
tinoleaf.NewDateColumn(&o.PlacedAt)
```

### `Label` {#label}

Đặt tiêu đề cột hiển thị trên bảng.

```go check="NewDateColumn,Label"
tinoleaf.NewDateColumn(&o.PlacedAt).Label("Ngày đặt")
```

### `Sortable` {#sortable}

Cho phép sắp xếp theo thứ tự thời gian (`Table.DefaultSort(&o.PlacedAt, tinoleaf.Desc)`).

```go check="NewDateColumn,Sortable"
tinoleaf.NewDateColumn(&o.PlacedAt).Sortable()
```

### `HideBelow` {#hide-below}

Ẩn cột dưới `schema.BreakpointMd` (`768 px`), `schema.BreakpointLg` (`1024 px`) hoặc `schema.BreakpointXl` (`1280 px`).

```go check="NewDateColumn,HideBelow,BreakpointLg"
tinoleaf.NewDateColumn(&o.PlacedAt).HideBelow(schema.BreakpointLg)
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/orders?sort=placed_at&dir=desc").
	AssertOK()
```

:::cards
- forms/date-picker | DatePicker | Ô chọn ngày lịch `YYYY-MM-DD`.
- forms/date-time-picker | DateTimePicker | Ô chọn ngày giờ RFC 3339 theo múi giờ panel.
:::
