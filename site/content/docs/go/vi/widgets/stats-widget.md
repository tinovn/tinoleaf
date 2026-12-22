---
title: StatsWidget
navTitle: StatsWidget
groupTitle: Widget
description: Hàng thẻ số liệu KPI trên trang tổng quan Go với NewStatsWidget, StatMoney/StatNumber/StatPercent, múi giờ WidgetContext và chip xu hướng.
order: 71
---

`tinoleaf.NewStatsWidget[U](id)` vẽ lưới thẻ số liệu KPI (`KpiGrid`) được tính mỗi khi trình duyệt gọi `GET {path}/_widgets/{id}`. Mỗi thẻ chạy hàm nhận `tinoleaf.WidgetContext[U]` (nhúng `context.Context` kèm `User *U` và `Timezone *time.Location`) trả về `(tinoleaf.StatValue, error)`.

:::showcase widget-stats

## Cách dùng {#cach-dung}

{{go-snippet:dashboard-widgets}}

## Các tuỳ chọn {#tuy-chon}

### `NewStatsWidget` {#new-stats-widget}

Khởi tạo widget số liệu với `id` chuẩn slug (chữ thường, chữ số và `-`), được `tinoleaf.New` kiểm trùng lúc khởi động.

```go check="NewStatsWidget"
tinoleaf.NewStatsWidget[models.User]("tong-quan")
```

### `Title` và `Span` {#title-and-span}

Đặt tiêu đề hiển thị phía trên lưới thẻ và độ rộng bố cục: `schema.WidgetSpanFull` (trọn hàng), `schema.WidgetSpanMain` (2/3) hoặc `schema.WidgetSpanSide` (1/3).

```go check="NewStatsWidget,Title,Span,WidgetSpanFull"
tinoleaf.NewStatsWidget[models.User]("tong-quan").
	Title("Tổng quan tháng này").
	Span(schema.WidgetSpanFull)
```

### `CanView` {#can-view}

Giới hạn người dùng được xem widget bằng `auth.Ability[U]` ngoài quyền `Panel.Access`. Widget bị từ chối bị ẩn khỏi `_schema?page=` và trả `403` trên `GET _widgets/{id}`.

```go check="NewStatsWidget,CanView"
tinoleaf.NewStatsWidget[models.User]("tong-quan").CanView(orderResource.CanViewAny)
```

### `Stat` và `StatNumber`, `StatMoney`, `StatPercent` {#stat-constructors}

Thêm từng thẻ số liệu theo đúng thứ tự khai báo: số lượng (`tinoleaf.StatNumber`), tiền tệ đơn vị nhỏ nhất mặc định `"VND"` (`tinoleaf.StatMoney`), hoặc phần trăm (`tinoleaf.StatPercent`, ví dụ `2.5` vẽ thành `2,5%`).

```go check="NewStatsWidget,Stat,StatMoney,StatNumber,StatPercent,WidgetContext,StatValue,Value"
tinoleaf.NewStatsWidget[models.User]("tong-quan").
	Stat(tinoleaf.StatMoney("Doanh thu", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
		return tinoleaf.Value(128400000), nil
	})).
	Stat(tinoleaf.StatNumber("Đơn hàng", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
		return tinoleaf.Value(342), nil
	})).
	Stat(tinoleaf.StatPercent("Tỷ lệ huỷ", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
		return tinoleaf.Value(1.8), nil
	}))
```

### `Stat.Currency` và `Stat.Decimals` {#currency-and-decimals}

Đổi mã tiền tệ ISO 4217 trên `StatMoney` và đặt số chữ số thập phân hiển thị.

```go check="StatMoney,Currency,Decimals,WidgetContext,StatValue,Value"
tinoleaf.StatMoney("Xuất khẩu", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
	return tinoleaf.Value(159900), nil
}).Currency("USD").Decimals(2)
```

### `Stat.Icon`, `Stat.Color`, `Stat.Description` {#stat-appearance}

Gắn ô biểu tượng hai lớp `schema.Icon`, màu nhấn `schema.Color` và dòng chú thích mặc định bên dưới con số.

```go check="StatMoney,Icon,Color,Description,IconCoins,ColorSuccess,WidgetContext,StatValue,Value"
tinoleaf.StatMoney("Doanh thu", func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.StatValue, error) {
	return tinoleaf.Value(128400000), nil
}).Icon(schema.IconCoins).Color(schema.ColorSuccess).Description("So với tháng trước")
```

### `tinoleaf.Value`, `Trend`, `Badge`, `Description`, `Sparkline` {#stat-value}

`tinoleaf.Value` nhận số hữu hạn (`NaN` hoặc `Inf` khiến riêng widget đó trả `500`). `.Trend(float64)` gắn chip phần trăm tăng/giảm (`+12,1%` xanh, âm đỏ, `0,0%` trung tính; `NaN`/`Inf` tự bỏ chip); `.Badge(label, schema.Color)` ưu tiên cao hơn `.Trend(..)`; `.Description(..)` ghi đè chú thích của `Stat`; `.Sparkline(points)` gắn `2..=60` điểm xu hướng hữu hạn vẽ thành đường nhỏ ngay trong thẻ KPI (`< 2` điểm tự lược bỏ, `> 60` điểm hoặc `NaN`/`Inf` trả lỗi `500` cô lập).

```go check="Value,Trend,Badge,Description,Sparkline,ColorWarning"
growing := tinoleaf.Value(128400000).Trend(12.1).Sparkline([]float64{12500000, 18400000, 15200000, 22100000})
alert := tinoleaf.Value(3).Badge("Cần nhập", schema.ColorWarning).Description("Mặt hàng dưới định mức")
```

> [!WARNING]
> `NewStatsWidget` chạy closure Go tự do nên **không** tự động đi qua `Query(ctx, user)` của resource. Luôn gắn `.CanView(..)` và đếm dữ liệu qua `resource.Query(ctx, ctx.User)` để người dùng bị giới hạn phạm vi không thấy số liệu ngoài quyền.

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK,AssertForbidden"
client.ActingAs(adminUser).Get("/admin/_widgets/tong-quan").AssertOK()
client.ActingAs(viewerUser).Get("/admin/_widgets/tong-quan").AssertForbidden()
```

:::cards
- widgets/dashboard-period | Bộ chọn kỳ tổng quan | Đọc `tinoleaf.PeriodFromContext(ctx)` và dùng `ComparePrevious(..)` để hiển thị dòng Kỳ trước.
- widgets/table-widget | TableWidget | Kết hợp hàng thẻ số liệu với bảng bản ghi mới nhất `NewTableWidget`.
- resources/scoping | Giới hạn phạm vi dòng | Quy tắc đếm dữ liệu qua `Resource.Query(ctx, ctx.User)`.
:::
