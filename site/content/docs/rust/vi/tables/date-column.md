---
title: DateColumn
navTitle: DateColumn
groupTitle: Cột bảng
description: Cột ngày và ngày giờ cho cột TemporalValue trong Rust, tự chọn định dạng theo kiểu cột và hiển thị trong thẻ <time> theo múi giờ panel.
order: 50.6
---

`DateColumn` gắn với cột `TemporalValue` (`jiff::civil::Date` hoặc `jiff::Timestamp`, kể cả dạng `Option`) và tự suy ra định dạng `date` hay `datetime` ngay lúc biên dịch. Bộ hiển thị vẽ thẻ ngữ nghĩa `<time dateTime="...">` theo ngôn ngữ và múi giờ của panel (`14/12/2026 09:12` tiếng Việt, `14 Dec 2026, 09:12` tiếng Anh).

:::showcase column-date

## Cách dùng {#cach-dung}

```rust check="DateColumn,Breakpoint,make,label,sortable,hide_below"
DateColumn::make(Order::placed_at)
    .label("Đặt lúc")
    .sortable()
    .hide_below(Breakpoint::Md)
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo cột thời gian từ cột `civil::Date` (phát `format: "date"`) hoặc `Timestamp` (phát `format: "datetime"`).

```rust check="DateColumn,make"
DateColumn::make(Order::placed_at)
```

### `label` {#label}

Đặt tiêu đề cột hiển thị trên bảng.

```rust check="DateColumn,make,label"
DateColumn::make(Order::placed_at).label("Ngày đặt")
```

### `sortable` {#sortable}

Cho phép sắp xếp theo thứ tự thời gian (`Table::default_sort(Order::placed_at, SortDirection::Desc)`).

```rust check="DateColumn,make,sortable"
DateColumn::make(Order::placed_at).sortable()
```

### `date_only` {#date-only}

Chỉ hiện ngày của cột `Timestamp`, theo múi giờ của panel: `2026-12-23T18:00Z` ở Việt Nam là 24/12/2026. Sắp xếp, bộ lọc và tệp CSV giữ nguyên giá trị đầy đủ. Gọi trên cột `civil::Date` thì panel báo lỗi lúc khởi động.

```rust check="DateColumn,make,date_only"
DateColumn::make(Order::placed_at).date_only()
```

### `time_only` {#time-only}

Chỉ hiện giờ (`01:00`), cho cột đứng cạnh cột ngày. Trỏ vào thì thấy đủ ngày giờ. Không dùng chung với `.lunar()`.

```rust check="DateColumn,make,time_only"
DateColumn::make(Order::placed_at).time_only()
```

### `hide_below` {#hide-below}

Ẩn cột dưới `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`) hoặc `Breakpoint::Xl` (`1280 px`).

```rust check="DateColumn,Breakpoint,make,hide_below"
DateColumn::make(Order::placed_at).hide_below(Breakpoint::Lg)
```

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
app.get("/admin/_rows/orders?sort=placed_at&dir=desc")
    .acting_as(&admin)
    .await
    .assert_ok();
```

:::cards
- forms/date-picker | DatePicker | Ô chọn ngày lịch `YYYY-MM-DD`.
- forms/date-time-picker | DateTimePicker | Ô chọn ngày giờ RFC 3339 theo múi giờ panel.
:::
