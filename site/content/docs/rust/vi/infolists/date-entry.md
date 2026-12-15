---
title: DateEntry
navTitle: DateEntry
groupTitle: Mục xem chi tiết
description: Mục ngày và ngày giờ chỉ đọc cho cột TemporalValue trong Rust, tự suy định dạng theo kiểu cột và hiển thị thẻ <time> theo múi giờ panel.
order: 55.6
---

`DateEntry` gắn với cột thời gian (`TemporalValue`: `jiff::civil::Date` hoặc `jiff::Timestamp`, kể cả dạng `Option`) và tự suy ra `format: "date"` hay `format: "datetime"` ngay lúc biên dịch. Bộ hiển thị vẽ thẻ ngữ nghĩa `<time dateTime="...">` theo ngôn ngữ và múi giờ của panel (`14/12/2026 09:30` tiếng Việt, `14 Dec 2026, 09:30` tiếng Anh).

:::showcase entry-date

## Cách dùng {#cach-dung}

```rust check="InfolistSection,DateEntry,make,entry,label,column_span_full"
InfolistSection::make("Thông tin đơn hàng")
    .entry(DateEntry::make(Order::placed_at).label("Đặt lúc").column_span_full())
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo mục thời gian từ cột `civil::Date` (phát `format: "date"`) hoặc `Timestamp` (phát `format: "datetime"`). Không cần truyền chuỗi định dạng bằng tay.

```rust check="DateEntry,make"
DateEntry::make(Order::placed_at)
```

### `label` {#label}

Đặt nhãn hiển thị của mục thời gian.

```rust check="DateEntry,make,label"
DateEntry::make(Order::placed_at).label("Đặt lúc")
```

### `column_span_full` {#column-span-full}

Cho mục chiếm trọn một hàng trong section nhiều cột.

```rust check="DateEntry,make,column_span_full"
DateEntry::make(Order::placed_at).column_span_full()
```

:::cards
- tables/date-column | DateColumn | Cột ngày và ngày giờ tương ứng trên bảng danh sách.
- forms/date-time-picker | DateTimePicker | Ô chọn ngày giờ RFC 3339 theo múi giờ panel.
:::
