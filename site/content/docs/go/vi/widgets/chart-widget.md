---
title: ChartWidget
navTitle: ChartWidget
groupTitle: Widget
description: Biểu đồ cột chồng, cột nhóm, đường và vùng hero vẽ thuần tino-ui trên trang tổng quan Go với NewChartWidget, bộ chọn khoảng thời gian và múi giờ panel.
order: 73
---

`tinoleaf.NewChartWidget[U](id, title)` vẽ biểu đồ trên trang tổng quan mà không cần cài thêm thư viện biểu đồ ngoài. Bộ hiển thị ánh xạ trực tiếp năm biến thể (`bar`, `grouped_bar`, `line`, `area_hero`, `donut`) lên `BarChart`, `LineChart`, `AreaChart` và `DonutChart` của `tino-ui`, nạp dữ liệu độc lập từ `GET {path}/_widgets/{id}?range=<key>`, hỗ trợ dò điểm bằng chuột, chạm hoặc bàn phím (`Tab`, `ArrowLeft`, `ArrowRight`, `Home`, `End`) và tuỳ chọn chuyển sang bảng số hoặc tải CSV ngay trên trình duyệt.

:::showcase widget-chart

## Cách dùng {#cach-dung}

{{go-snippet:chart-widget}}

## Các tuỳ chọn {#tuy-chon}

### `NewChartWidget` và biến thể hiển thị {#variants}

Khởi tạo widget biểu đồ với `id` chuẩn slug (duy nhất giữa mọi widget trên panel) và tiêu đề không rỗng. Biến thể mặc định là cột chồng `.Bar()`, có thể chuyển sang cột nhóm `.GroupedBar()`, biểu đồ đường `.Line()`, vùng hero nền tối `.AreaHero()` hoặc biểu đồ tròn tỷ trọng `.Donut()`.

```go check="NewChartWidget,Subtitle,Bar,GroupedBar,Line,AreaHero,Donut,Span,WidgetSpanMain"
tinoleaf.NewChartWidget[models.User]("revenue-chart", "Doanh thu theo ngày").
	Subtitle("Đơn đã thanh toán theo múi giờ cửa hàng").
	Bar().
	Span(schema.WidgetSpanMain)
```

### Biểu đồ tròn Donut, chế độ Bảng số và tải CSV (`Donut`, `TableView`, `CSVDownload`) {#donut-table-csv}

- `.Donut()` vẽ vòng tròn tỷ trọng từ đúng `1` chuỗi số không âm (tối đa `6` lát lớn nhất + tự gom phần dư vào lát `"Khác"`, chú giải luôn kèm giá trị và `%` trên bảng màu độc lập với bộ màu giao diện). Nhiều hơn `1` chuỗi hoặc có số âm sẽ trả lỗi `500` cô lập riêng widget.
- `.TableView(true)` (mặc định tắt) bật thanh gạt `Biểu đồ | Bảng số` ngay đầu thẻ mà không gọi lại máy chủ (riêng `donut` có thêm cột `Tỷ trọng`).
- `.CSVDownload(true)` (mặc định tắt) bật nút `Tải CSV` trên trình duyệt từ dữ liệu đang hiển thị (UTF-8 BOM và tự khử công thức CSV).

```go check="NewChartWidget,Donut,Span,WidgetSpanSide,Number,TableView,CSVDownload"
tinoleaf.NewChartWidget[models.User]("orders-by-status", "Tỷ trọng đơn theo trạng thái").
	Donut().
	Span(schema.WidgetSpanSide).
	Number().
	TableView(true).
	CSVDownload(true)
```

### Định dạng giá trị (`Number`, `Money`, `Percent`, `Currency`) {#format}

Chọn cách định dạng số trong tooltip và trục tung theo ngôn ngữ panel: `.Number()`, `.Money("VND")` (mã ISO 4217 ba chữ cái in hoa) hoặc `.Percent()`.

```go check="NewChartWidget,Money,YAxis,HighlightLast,Every"
tinoleaf.NewChartWidget[models.User]("revenue-chart", "Doanh thu theo ngày").
	Money("VND").
	YAxis(true).
	HighlightLast(true).
	Every(2)
```

### Trục tung, nhấn cột cuối và nhịp nhãn (`YAxis`, `HighlightLast`, `Every`) {#axis-options}

- `.YAxis(true)` hiện cột trục dọc rút gọn trên biểu đồ cột.
- `.HighlightLast(true)` tô đậm cột cuối bằng màu thương hiệu và làm dịu các cột trước.
- `.Every(n)` (`1..=31`) hiển thị nhãn trục ngang mỗi `n` cột và luôn giữ nhãn cuối.

### Bộ lọc khoảng thời gian (`Ranges`, `DefaultRange`) {#ranges}

Khai báo tối đa `6` khoảng thời gian bằng `tinoleaf.ChartRange{Key, Label}`. Giao diện dựng thanh chọn `Segmented` ở góc phải đầu thẻ và tự gọi lại `GET {path}/_widgets/{id}?range=<key>` khi người dùng chuyển khoảng. `tinoleaf.New` từ chối lúc khởi động nếu quá `6` khoảng, khoá trùng, sai dạng slug hoặc `DefaultRange` không nằm trong `Ranges`.

```go check="NewChartWidget,Ranges,ChartRange,DefaultRange"
tinoleaf.NewChartWidget[models.User]("revenue-chart", "Doanh thu theo ngày").
	Ranges(
		tinoleaf.ChartRange{Key: "7d", Label: "7 ngày"},
		tinoleaf.ChartRange{Key: "14d", Label: "14 ngày"},
		tinoleaf.ChartRange{Key: "30d", Label: "30 ngày"},
	).
	DefaultRange("14d")
```

### Nạp dữ liệu và phân quyền (`Load`, `CanView`, `NewChartData`, `NewChartSeries`) {#load-and-auth}

Hàm trong `.Load(..)` nhận `tinoleaf.WidgetContext[U]` gồm `ctx.User`, `ctx.Timezone` (`*time.Location`) và khoảng thời gian đã kiểm tra (`ctx.Range`). Dữ liệu trả về qua `NewChartData` và `NewChartSeries` được kiểm chặt trước khi phát JSON:

- Tối đa `366` nhãn và tối đa `8` chuỗi (`AreaHero` chỉ cho phép tối đa `1` chuỗi).
- Độ dài `Values` của từng chuỗi phải khớp đúng độ dài `Labels`.
- Mọi giá trị phải hữu hạn (`NaN` hoặc `Inf` khiến riêng widget trả `500` cô lập).

```go check="NewChartWidget,CanView,Load,WidgetContext,ChartData,NewChartData,Summary,Delta,DeltaTone,Series,NewChartSeries,Color,ColorSuccess"
tinoleaf.NewChartWidget[models.User]("revenue-chart", "Doanh thu theo ngày").
	CanView(orders.CanViewAny).
	Load(func(ctx tinoleaf.WidgetContext[models.User]) (tinoleaf.ChartData, error) {
		_ = ctx.Timezone
		_ = ctx.Range
		return tinoleaf.NewChartData([]string{"14/12", "15/12"}).
			Summary("1.200.000 đ").
			Delta("+14,2%").
			DeltaTone(schema.ColorSuccess).
			Series(tinoleaf.NewChartSeries("Doanh thu", []float64{600000, 600000}).Color(schema.ColorSuccess)), nil
	})
```

> [!WARNING]
> Luôn giới hạn quyền hiển thị bằng `.CanView(..)` và truy vấn dữ liệu qua `resource.Query(ctx, ctx.User)`. Khi gom doanh thu theo ngày, hãy tính mốc `00:00` địa phương bằng `ctx.Timezone` để đơn lúc nửa đêm không bị lệch ngày sang hôm trước theo UTC.

## Kiểm thử {#kiem-thu}

Có thể gọi trực tiếp `chart.Data(ctx, "7d")` trong unit test để kiểm tra gom ngày theo múi giờ và kiểm tra giới hạn payload:

```go check="WidgetContext,Data"
ctx := tinoleaf.WidgetContext[models.User]{Context: r, User: user, Timezone: zone}
payload, err := chart.Data(ctx, "7d")
```

:::cards
- widgets/dashboard-period | Bộ chọn kỳ tổng quan | Đồng bộ biểu đồ theo kỳ toàn trang và ưu tiên `?range=` cục bộ khi người dùng chuyển trên thẻ.
- widgets/stats-widget | StatsWidget | Ghép hàng thẻ số liệu KPI phía trên biểu đồ.
- widgets/table-widget | TableWidget | Bảng bản ghi mới nhất: nhiều cột thì để cả hàng; chỉ bảng ít cột mới ghép `WidgetSpanSide` cạnh biểu đồ `WidgetSpanMain`.
:::
