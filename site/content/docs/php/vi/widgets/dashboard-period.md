---
title: Bộ chọn kỳ tổng quan
navTitle: Bộ chọn kỳ
groupTitle: Widget
description: Bộ chọn kỳ toàn trang Tổng quan trên PHP với DashboardPeriod, múi giờ panel, chọn khoảng ngày tuỳ chọn và so sánh với kỳ liền trước.
order: 74
---

`Panel::dashboardPeriod(?DashboardPeriod)` gắn một bộ chọn kỳ gọn ngay góc phải `PageHeader` của trang Tổng quan. Bộ chọn đồng bộ hai chiều với URL (`?period=30d&compare=1` hoặc `?period=custom&from=2026-12-01&to=2026-12-15&compare=1`), quy đổi biên nửa đêm theo `panel.timezone` bằng `CarbonImmutable` và truyền `ResolvedPeriod` vào mọi widget qua `$ctx->period`.

:::showcase widget-period

## Cách dùng {#cach-dung}

{{php-snippet:dashboard-period}}

## Cấu hình `DashboardPeriod` {#cau-hinh}

- `DashboardPeriod::standard()` khởi tạo sẵn 4 mốc chuẩn (`today`, `7d`, `30d`, `quarter`) tự dịch nhãn theo `panel.locale`, mặc định `30d` và giới hạn `maxDays(366)`.
- `->defaultPeriod(PeriodPresetKind)` chọn mốc mặc định khi URL chưa có `?period=`.
- `->allowCustom()` bật mốc `"Tuỳ chọn…"` cho phép chọn khoảng ngày `from`–`to` bằng `DateRangeInput`.
- `->allowCompare()` bật công tắc `"So với kỳ trước"`; gọi thêm `->defaultCompare()` để bật sẵn khi mở trang.
- `->maxDays(int)` đặt giới hạn số ngày tối đa của khoảng tuỳ chọn (`1..731`, mặc định `366`). `PanelChecker` kiểm hợp lệ lúc khởi động.

```php check="DashboardPeriod,PeriodPresetKind,standard,defaultPeriod,allowCustom,allowCompare,defaultCompare,maxDays"
$period = DashboardPeriod::standard()
    ->defaultPeriod(PeriodPresetKind::Days30)
    ->allowCustom()
    ->allowCompare()
    ->defaultCompare()
    ->maxDays(366);
```

## Đọc `$ctx->period` trong widget {#doc-trong-widget}

Khi panel bật `dashboardPeriod`, thuộc tính chỉ đọc `$ctx->period` trên `WidgetContext` chứa đối tượng `ResolvedPeriod`:

- `$period->start` và `$period->end`: `CarbonImmutable` UTC của `[00:00:00 từ ngày, 00:00:00 ngày sau đến ngày)` theo múi giờ panel.
- `$period->from`, `$period->to` (`YYYY-MM-DD`) và `$period->days` (số ngày lịch).
- `$period->previousStart` và `$period->previousEnd`: khoảng liền trước cùng độ dài (`previousEnd == start`, không chồng lấp) khi chế độ so sánh đang bật, hoặc `null` khi tắt.

Trong `StatsWidget`, gọi `StatValue::of($now)->comparePrevious($now, $before)` để tự tính chip `%` và `previous_value`; trong `TableWidget`, dùng `->queryWithContext(...)` để lọc truy vấn theo `$ctx->period`.

```php check="StatValue,WidgetContext,of,comparePrevious"
$makeRevenue = static function (WidgetContext $ctx, int $current, int $previous): StatValue {
    $value = StatValue::of($current);
    if ($ctx->period?->previousStart !== null) {
        $value = $value->comparePrevious($current, $previous);
    }

    return $value;
};
```

## Thứ tự kiểm và mã lỗi HTTP {#kiem-loi-http}

Trên `GET {path}/_widgets/{id}?period=&from=&to=&compare=&range=`:

1. Kiểm đăng nhập (`401`), quyền panel (`403`), tìm widget (`404`) và quyền xem widget (`403`) **trước** khi kiểm tham số kỳ.
2. Kỳ lạ, `period=custom` khi chưa bật `allowCustom`, `from > to`, ngày sai, vượt `maxDays` hoặc `compare=1` khi chưa bật `allowCompare` đều trả `422 ValidationError`.
3. Khi `ChartWidget` có khai `ranges` riêng và người dùng gửi `?range=` cục bộ, `?range=` cục bộ được ưu tiên cho riêng biểu đồ đó.

:::cards
- widgets/stats-widget | StatsWidget | Hiển thị thẻ số liệu KPI kèm huy hiệu biến động và dòng Kỳ trước.
- widgets/chart-widget | ChartWidget | Biểu đồ theo ngày tự đồng bộ với kỳ tổng quan và hỗ trợ đổi range cục bộ.
:::
