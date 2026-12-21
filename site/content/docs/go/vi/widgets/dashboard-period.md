---
title: Bộ chọn kỳ tổng quan
navTitle: Bộ chọn kỳ
groupTitle: Widget
description: Bộ chọn kỳ toàn trang Tổng quan trên Go với DashboardPeriod, múi giờ panel, khoảng ngày tuỳ chọn và so sánh với kỳ liền trước.
order: 74
---

`Panel.DashboardPeriod(*DashboardPeriod)` gắn một bộ chọn kỳ gọn ngay góc phải `PageHeader` của trang Tổng quan. Bộ chọn đồng bộ hai chiều với URL (`?period=30d&compare=1` hoặc `?period=custom&from=2026-12-01&to=2026-12-15&compare=1`), quy đổi biên nửa đêm theo `panel.timezone` trên máy chủ và truyền `*ResolvedPeriod` xuống mọi widget qua `ctx.Period` và `tinoleaf.PeriodFromContext(ctx)`.

:::showcase widget-period

## Cách dùng {#cach-dung}

{{go-snippet:dashboard-period}}

## Cấu hình `DashboardPeriod` {#cau-hinh}

- `tinoleaf.StandardDashboardPeriod()` khởi tạo sẵn 4 mốc chuẩn (`today`, `7d`, `30d`, `quarter`) tự dịch nhãn theo `panel.Locale`, mặc định `30d` và giới hạn `MaxDays(366)`.
- `.Default(schema.PeriodPresetKind)` chọn mốc mặc định khi URL không có `?period=`.
- `.AllowCustom()` bật mốc `"Tuỳ chọn…"` cho phép chọn khoảng ngày `from`–`to` bằng `DateRangeInput`.
- `.AllowCompare()` bật công tắc `"So với kỳ trước"`; gọi thêm `.DefaultCompare()` để bật sẵn khi mở trang.
- `.MaxDays(int)` đặt giới hạn số ngày tối đa của khoảng tuỳ chọn (`1..731`, mặc định `366`). `Panel` kiểm hợp lệ lúc khởi động.

```go check="StandardDashboardPeriod,Default,AllowCustom,AllowCompare,DefaultCompare,MaxDays,PeriodPreset30d"
period := tinoleaf.StandardDashboardPeriod().
	Default(schema.PeriodPreset30d).
	AllowCustom().
	AllowCompare().
	DefaultCompare().
	MaxDays(366)
```

## Đọc kỳ trong widget {#doc-trong-widget}

Khi panel bật `DashboardPeriod`, cả `ctx.Period` lẫn `tinoleaf.PeriodFromContext(ctx)` đều trả về `*ResolvedPeriod` gồm:

- `Start` và `End`: mốc `time.Time` UTC của `[00:00:00 từ ngày, 00:00:00 ngày sau đến ngày)` theo `panel.timezone`.
- `From`, `To` (`YYYY-MM-DD`) và `Days` (số ngày lịch).
- `PrevStart`, `PrevEnd`: con trỏ `*time.Time` cho kỳ liền trước cùng độ dài (`*PrevEnd == Start`, không chồng lấp) khi chế độ so sánh bật, hoặc `nil` khi tắt.

Dùng `StatValue.ComparePrevious(now, before)` trong `NewStatsWidget` để tự sinh chip `%` và `PreviousValue`, và `TableWidget.QueryWithContext(..)` để lọc bảng theo `ctx.Period`.

```go check="PeriodFromContext,WidgetContext,StatValue,Value,ComparePrevious"
func buildRevenueStat(ctx tinoleaf.WidgetContext[models.User], current, previous int64) tinoleaf.StatValue {
	val := tinoleaf.Value(current)
	if p := tinoleaf.PeriodFromContext(ctx); p != nil && p.PrevStart != nil {
		val = val.ComparePrevious(float64(current), float64(previous))
	}
	return val
}
```

## Thứ tự kiểm và mã lỗi HTTP {#kiem-loi-http}

Trên `GET {path}/_widgets/{id}?period=&from=&to=&compare=&range=`:

1. Kiểm đăng nhập (`401`), quyền panel (`403`), tìm widget (`404`) và quyền xem widget (`403`) **trước** khi kiểm tham số kỳ.
2. Kỳ lạ, `period=custom` khi chưa bật `AllowCustom`, `from > to`, ngày sai, vượt `MaxDays` hoặc `compare=1` khi chưa bật `AllowCompare` đều trả `422 ValidationError`.
3. Khi `NewChartWidget` có khai `Ranges` và người dùng gửi `?range=` cục bộ, `?range=` cục bộ được ưu tiên cho riêng biểu đồ đó.

:::cards
- widgets/stats-widget | StatsWidget | Hiển thị thẻ số liệu KPI kèm huy hiệu biến động và dòng Kỳ trước.
- widgets/chart-widget | ChartWidget | Biểu đồ theo ngày tự đồng bộ với kỳ tổng quan và hỗ trợ đổi range cục bộ.
:::
