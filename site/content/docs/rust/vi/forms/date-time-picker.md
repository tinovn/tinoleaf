---
title: DateTimePicker
navTitle: DateTimePicker
groupTitle: Trường nhập
description: Ô chọn ngày giờ cho cột DateTimeValue (jiff::Timestamp) trong Rust, hiển thị theo múi giờ panel và gửi chuỗi RFC 3339 có độ lệch múi giờ.
order: 40.8
---

`DateTimePicker` gắn với cột `DateTimeValue` (`jiff::Timestamp` hoặc `Option<jiff::Timestamp>`). Bộ hiển thị tự quy đổi thời điểm sang giờ địa phương của `Panel::timezone` (mặc định `Asia/Ho_Chi_Minh`) và gửi lên máy chủ chuỗi RFC 3339 đầy đủ độ lệch (ví dụ `"2026-12-15T09:30:00+07:00"`), độc lập hoàn toàn với múi giờ máy tính người dùng.

:::showcase field-datetime

## Cách dùng {#cach-dung}

```rust check="DateTimePicker,make,label,hint,required"
DateTimePicker::make(Order::placed_at)
    .label("Thời điểm đặt đơn")
    .hint("Tính theo giờ Việt Nam (Asia/Ho_Chi_Minh).")
    .required()
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo ô ngày giờ từ cột `jiff::Timestamp` hoặc `Option<jiff::Timestamp>`.

```rust check="DateTimePicker,make"
DateTimePicker::make(Order::placed_at)
```

### `label`, `required`, `disabled` {#state}

Đặt nhãn hiển thị, đánh dấu bắt buộc hoặc khoá chỉ đọc.

```rust check="DateTimePicker,make,label,required,disabled"
DateTimePicker::make(Order::placed_at).label("Giờ tạo đơn").required();
DateTimePicker::make(Order::placed_at).disabled();
```

### `hint`, `placeholder`, `column_span_full` {#assist}

Gắn chú thích trợ năng, gợi ý và cờ trải rộng toàn hàng.

```rust check="DateTimePicker,make,hint,placeholder,column_span_full"
DateTimePicker::make(Order::placed_at)
    .hint("Hiển thị theo múi giờ cấu hình trên Panel.")
    .column_span_full()
```

## Kiểm thử {#kiem-thu}

```rust check="patch,acting_as,json,assert_ok"
app.patch("/admin/_records/orders/1")
    .acting_as(&admin)
    .json(serde_json::json!({ "placed_at": "2026-12-15T09:30:00+07:00" }))
    .await
    .assert_ok();
```

:::cards
- forms/date-picker | DatePicker | Ô chọn ngày lịch không giờ phút.
- core-concepts/localization-and-money | Tiếng Việt, tiền VND và múi giờ | Cách `Panel::timezone` điều phối hiển thị ngày giờ.
:::
