---
title: ChartWidget
navTitle: ChartWidget
groupTitle: Widget
description: Biểu đồ cột chồng, cột nhóm, đường và vùng hero vẽ thuần tino-ui trên trang tổng quan PHP với ChartWidget, bộ chọn khoảng thời gian và múi giờ panel.
order: 73
---

`ChartWidget::make($id, $title)` vẽ biểu đồ trên trang tổng quan mà không cần cài thêm thư viện biểu đồ ngoài. Bộ hiển thị ánh xạ trực tiếp năm biến thể (`bar`, `grouped_bar`, `line`, `area_hero`, `donut`) lên `BarChart`, `LineChart`, `AreaChart` và `DonutChart` của `tino-ui`, nạp dữ liệu độc lập từ `GET {path}/_widgets/{id}?range=<key>`, hỗ trợ dò điểm bằng chuột, chạm hoặc bàn phím (`Tab`, `ArrowLeft`, `ArrowRight`, `Home`, `End`) và tuỳ chọn chuyển sang bảng số hoặc tải CSV ngay trên trình duyệt.

:::showcase widget-chart

## Cách dùng {#cach-dung}

{{php-snippet:chart-widget}}

## Các tuỳ chọn {#tuy-chon}

### `ChartWidget::make` và biến thể hiển thị {#variants}

Khởi tạo widget biểu đồ với `$id` chuẩn slug (duy nhất giữa mọi widget trên panel) và tiêu đề không rỗng. Biến thể mặc định là cột chồng `->bar()`, có thể chuyển sang cột nhóm `->groupedBar()`, biểu đồ đường `->line()`, vùng hero nền tối `->areaHero()` hoặc biểu đồ tròn tỷ trọng `->donut()`.

```php check="ChartWidget,subtitle,bar,groupedBar,line,areaHero,donut,span,WidgetSpan"
ChartWidget::make('revenue-chart', 'Doanh thu theo ngày')
    ->subtitle('Đơn đã thanh toán theo múi giờ cửa hàng')
    ->bar()
    ->span(WidgetSpan::Main);
```

### Biểu đồ tròn Donut, chế độ Bảng số và tải CSV (`donut`, `tableView`, `csvDownload`) {#donut-table-csv}

- `->donut()` vẽ vòng tròn tỷ trọng từ đúng `1` chuỗi số không âm (tối đa `6` lát lớn nhất + tự gom phần dư vào lát `"Khác"`, chú giải luôn kèm giá trị và `%` trên bảng màu độc lập với bộ màu giao diện). Nhiều hơn `1` chuỗi hoặc có số âm sẽ trả lỗi `500` cô lập riêng widget.
- `->tableView()` (mặc định tắt) bật thanh gạt `Biểu đồ | Bảng số` ngay đầu thẻ mà không gọi lại máy chủ (riêng `donut` có thêm cột `Tỷ trọng`).
- `->csvDownload()` (mặc định tắt) bật nút `Tải CSV` trên trình duyệt từ dữ liệu đang hiển thị (UTF-8 BOM và tự khử công thức CSV).

```php check="ChartWidget,donut,span,WidgetSpan,number,tableView,csvDownload"
ChartWidget::make('orders-by-status', 'Tỷ trọng đơn theo trạng thái')
    ->donut()
    ->span(WidgetSpan::Side)
    ->number()
    ->tableView()
    ->csvDownload();
```

### Định dạng giá trị (`number`, `money`, `percent`, `currency`) {#format}

Chọn cách định dạng số trong tooltip và trục tung theo ngôn ngữ panel: `->number()`, `->money('VND')` (mã ISO 4217 ba chữ cái in hoa) hoặc `->percent()`.

```php check="ChartWidget,money,yAxis,highlightLast,every"
ChartWidget::make('revenue-chart', 'Doanh thu theo ngày')
    ->money('VND')
    ->yAxis(true)
    ->highlightLast(true)
    ->every(2);
```

### Trục tung, nhấn cột cuối và nhịp nhãn (`yAxis`, `highlightLast`, `every`) {#axis-options}

- `->yAxis(true)` hiện cột trục dọc rút gọn trên biểu đồ cột.
- `->highlightLast(true)` tô đậm cột cuối bằng màu thương hiệu và làm dịu các cột trước.
- `->every($n)` (`1..31`) hiển thị nhãn trục ngang mỗi `$n` cột và luôn giữ nhãn cuối.

### Bộ lọc khoảng thời gian (`ranges`, `defaultRange`) {#ranges}

Khai báo tối đa `6` khoảng thời gian bằng `ChartRange::make($key, $label)`. Giao diện dựng thanh chọn `Segmented` ở góc phải đầu thẻ và tự gọi lại `GET {path}/_widgets/{id}?range=<key>` khi người dùng chuyển khoảng. `Panel::check()` từ chối lúc khởi động nếu quá `6` khoảng, khoá trùng, sai dạng slug hoặc `defaultRange` không nằm trong `ranges`.

```php check="ChartWidget,ranges,ChartRange,defaultRange"
ChartWidget::make('revenue-chart', 'Doanh thu theo ngày')
    ->ranges(
        ChartRange::make('7d', '7 ngày'),
        ChartRange::make('14d', '14 ngày'),
        ChartRange::make('30d', '30 ngày'),
    )
    ->defaultRange('14d');
```

### Nạp dữ liệu và phân quyền (`load`, `canView`, `ChartData`, `ChartSeries`) {#load-and-auth}

Closure trong `->load(..)` nhận `WidgetContext` gồm `$ctx->user`, `$ctx->timezone` (`CarbonTimeZone`) và khoảng thời gian đã kiểm tra (`$ctx->range`). Dữ liệu trả về qua `ChartData::make` và `ChartSeries::make` được kiểm chặt trước khi phát JSON:

- Tối đa `366` nhãn và tối đa `8` chuỗi (`areaHero` chỉ cho phép tối đa `1` chuỗi).
- Độ dài mảng giá trị của từng chuỗi phải khớp đúng độ dài mảng nhãn.
- Mọi giá trị phải hữu hạn (`NAN` hoặc `INF` khiến riêng widget trả `500` cô lập).

```php check="ChartWidget,canView,load,WidgetContext,ChartData,summary,delta,deltaTone,series,ChartSeries,color,Color"
ChartWidget::make('revenue-chart', 'Doanh thu theo ngày')
    ->canView([OrderPolicy::class, 'viewAny'])
    ->load(static fn (WidgetContext $ctx): ChartData => ChartData::make(['14/12', '15/12'])
        ->summary('1.200.000 đ')
        ->delta('+14,2%')
        ->deltaTone(Color::Success)
        ->series(ChartSeries::make('Doanh thu', [600000, 600000])->color(Color::Success)));
```

> [!WARNING]
> Luôn giới hạn quyền hiển thị bằng `->canView(..)` và truy vấn dữ liệu qua `OrderResource::query($ctx->user)`. Khi gom doanh thu theo ngày, hãy tính mốc `00:00` địa phương bằng `$ctx->timezone` để đơn lúc nửa đêm không bị lệch ngày sang hôm trước theo UTC.

## Kiểm thử {#kiem-thu}

Có thể gọi trực tiếp `$chart->data($ctx, '7d')` trong unit test để kiểm tra gom ngày theo múi giờ và kiểm tra giới hạn payload:

```php check="WidgetContext,data"
$ctx = new WidgetContext($user, new \Carbon\CarbonTimeZone('Asia/Ho_Chi_Minh'), '7d');
$payload = $chart->data($ctx, '7d');
```

:::cards
- widgets/dashboard-period | Bộ chọn kỳ tổng quan | Đồng bộ biểu đồ theo kỳ toàn trang và ưu tiên `?range=` cục bộ khi người dùng chuyển trên thẻ.
- widgets/stats-widget | StatsWidget | Ghép hàng thẻ số liệu KPI phía trên biểu đồ.
- widgets/table-widget | TableWidget | Bảng bản ghi mới nhất: nhiều cột thì để cả hàng; chỉ bảng ít cột mới ghép `WidgetSpan::Side` cạnh biểu đồ `WidgetSpan::Main`.
:::
