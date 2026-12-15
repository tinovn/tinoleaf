---
title: DatePicker
navTitle: DatePicker
groupTitle: Trường nhập
description: Ô chọn ngày lịch chuẩn YYYY-MM-DD cho cột DateValue (jiff::civil::Date) trong Rust, không bị dịch chuyển theo múi giờ trình duyệt.
order: 40.7
---

`DatePicker` gắn với cột `DateValue` (`jiff::civil::Date` hoặc `Option<jiff::civil::Date>`). Giá trị trao đổi trong JSON `schema/v1` luôn là chuỗi `YYYY-MM-DD` (hoặc `null` khi bỏ trống), hoàn toàn không bị cộng trừ độ lệch múi giờ.

:::showcase field-date

## Cách dùng {#cach-dung}

```rust check="DatePicker,make,label,hint,required"
DatePicker::make(Promotion::starts_on)
    .label("Ngày bắt đầu")
    .hint("Tính trọn ngày theo lịch cửa hàng.")
    .required()
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo ô chọn ngày từ cột `jiff::civil::Date` hoặc `Option<jiff::civil::Date>` (truyền `Timestamp` sẽ báo lỗi biên dịch để buộc dùng `DateTimePicker`).

```rust check="DatePicker,make"
DatePicker::make(Promotion::starts_on)
```

### `label`, `required`, `disabled` {#state}

Đặt nhãn hiển thị, đánh dấu bắt buộc hoặc khoá chỉ đọc.

```rust check="DatePicker,make,label,required,disabled"
DatePicker::make(Promotion::starts_on).label("Ngày áp dụng").required();
DatePicker::make(Promotion::ends_on).disabled();
```

### `hint`, `placeholder`, `column_span_full` {#assist}

Gắn chú thích trợ năng, gợi ý và cờ trải rộng cột.

```rust check="DatePicker,make,hint,placeholder,column_span_full"
DatePicker::make(Promotion::starts_on)
    .placeholder("YYYY-MM-DD")
    .hint("Định dạng chuẩn ISO 8601.")
    .column_span_full()
```

## Kiểm thử {#kiem-thu}

```rust check="patch,acting_as,json,assert_ok"
app.patch("/admin/_records/promotions/1")
    .acting_as(&admin)
    .json(serde_json::json!({ "starts_on": "2026-12-20" }))
    .await
    .assert_ok();
```

:::cards
- forms/date-time-picker | DateTimePicker | Ô chọn ngày kèm giờ phút theo múi giờ panel.
- tables/date-column | DateColumn | Cột hiển thị ngày `15/12/2026` trên bảng danh sách.
:::
