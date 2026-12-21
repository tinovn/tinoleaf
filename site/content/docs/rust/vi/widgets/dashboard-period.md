---
title: Bộ chọn kỳ tổng quan
navTitle: Bộ chọn kỳ
groupTitle: Widget
description: Bộ chọn kỳ toàn trang Tổng quan trên Rust với DashboardPeriod, múi giờ panel, chọn khoảng ngày tuỳ chọn và so sánh với kỳ liền trước.
order: 74
---

`Panel::dashboard_period(DashboardPeriod)` gắn một bộ chọn kỳ gọn ngay góc phải `PageHeader` của trang Tổng quan. Bộ chọn đồng bộ hai chiều với URL (`?period=30d&compare=1` hoặc `?period=custom&from=2026-12-01&to=2026-12-15&compare=1`), gửi mã kỳ lên máy chủ để cắt biên nửa đêm theo đúng `panel.timezone`, rồi truyền `ResolvedPeriod` vào mọi widget (`StatsWidget`, `ChartWidget`, `TableWidget`) qua `WidgetContext`.

:::showcase widget-period

## Cách dùng {#cach-dung}

{{snippet:dashboard-period}}

## Cấu hình `DashboardPeriod` {#cau-hinh}

- `DashboardPeriod::standard()` khởi tạo sẵn 4 mốc chuẩn (`today`, `7d`, `30d`, `quarter`) tự dịch nhãn theo `panel.locale` (`Hôm nay`, `7 ngày`, `30 ngày`, `Quý này` hoặc `Today`, `7 days`, `30 days`, `This quarter`), mặc định `30d` và giới hạn `max_days(366)`.
- `.default_period(PeriodKind)` chọn mốc mặc định khi URL chưa có `?period=`.
- `.allow_custom()` bật mốc `"Tuỳ chọn…"` cho phép chọn khoảng ngày `from`–`to` bằng lịch `DateRangeInput`.
- `.allow_compare()` bật công tắc `"So với kỳ trước"`; gọi thêm `.default_compare()` để bật sẵn khi mở trang.
- `.max_days(u16)` đặt giới hạn số ngày tối đa của khoảng tuỳ chọn (`1..=731`, mặc định `366`) nhằm chặn truy vấn quét nhiều năm. `Panel::check` kiểm hợp lệ toàn bộ cấu hình lúc khởi động.

```rust check="DashboardPeriod,PeriodKind,standard,default_period,allow_custom,allow_compare,default_compare,max_days,Days30"
let period = DashboardPeriod::standard()
    .default_period(PeriodKind::Days30)
    .allow_custom()
    .allow_compare()
    .default_compare()
    .max_days(366);
```

## Đọc `ctx.period()` trong widget {#doc-trong-widget}

Khi panel bật `dashboard_period`, `ctx.period()` trả về `Some(&ResolvedPeriod)` chứa:

- `start` và `end`: mốc `Timestamp` UTC của `[00:00:00 từ ngày, 00:00:00 ngày sau đến ngày)` theo `panel.timezone`.
- `from`, `to` (`YYYY-MM-DD`) và `days` (số ngày lịch).
- `previous`: `Some((prev_start, prev_end))` cùng độ dài liền trước (`prev_end == start`, không chồng lấp) khi chế độ so sánh đang bật, hoặc `None` khi tắt.

Trong `StatsWidget`, gọi `StatValue::compare_previous(now, before)` để tự tính chip biến động `%` và định dạng `previous_value` theo ngôn ngữ panel; trong `TableWidget`, dùng `.query_with_context(..)` để lọc dòng theo `ctx.period()`.

```rust check="StatValue,WidgetContext,new,compare_previous,period"
fn build_revenue_stat(ctx: &WidgetContext<User>, current: i64, previous: Option<i64>) -> StatValue {
    let mut value = StatValue::new(current);
    if ctx.period().is_some_and(|p| p.previous.is_some())
        && let Some(prev) = previous
    {
        value = value.compare_previous(current as f64, prev as f64);
    }
    value
}
```

## Thứ tự kiểm và mã lỗi HTTP {#kiem-loi-http}

Trên `GET {path}/_widgets/{id}?period=&from=&to=&compare=&range=`:

1. Kiểm đăng nhập (`401`), quyền panel (`403`), tìm widget (`404`) và quyền xem widget (`403`) **trước** khi đọc tham số kỳ.
2. Kỳ không thuộc danh sách đã khai, `period=custom` khi chưa bật `allow_custom`, `from > to`, định dạng ngày sai, khoảng ngày vượt `max_days` hoặc `compare=1` khi chưa bật `allow_compare` đều trả `422 ValidationError`.
3. Khi một `ChartWidget` có khai `ranges` riêng và người dùng bấm đổi `?range=` cục bộ trên thẻ biểu đồ, `?range=` cục bộ được ưu tiên cho riêng thẻ đó.

:::cards
- widgets/stats-widget | StatsWidget | Hiển thị thẻ số liệu KPI kèm huy hiệu biến động và dòng Kỳ trước.
- widgets/chart-widget | ChartWidget | Biểu đồ theo ngày tự đồng bộ với kỳ tổng quan và hỗ trợ đổi range cục bộ.
:::
