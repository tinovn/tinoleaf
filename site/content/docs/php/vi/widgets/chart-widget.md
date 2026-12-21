---
title: ChartWidget
navTitle: ChartWidget
groupTitle: Widget
description: Biểu đồ cột chồng, cột nhóm, đường và vùng hero vẽ thuần tino-ui trên trang tổng quan PHP với ChartWidget, bộ chọn khoảng thời gian và múi giờ panel.
order: 73
---

`ChartWidget::make($id, $title)` vẽ biểu đồ chuỗi thời gian ngay trên trang tổng quan mà không cần cài thêm thư viện biểu đồ ngoài. Bộ hiển thị ánh xạ trực tiếp bốn biến thể (`bar`, `grouped_bar`, `line`, `area_hero`) lên `BarChart`, `LineChart` và `AreaChart` của `tino-ui`, nạp dữ liệu độc lập từ `GET {path}/_widgets/{id}?range=<key>` và hỗ trợ dò điểm bằng chuột, chạm hoặc bàn phím (`Tab`, `ArrowLeft`, `ArrowRight`, `Home`, `End`).

:::showcase widget-chart

## Cách dùng {#cach-dung}

```php file="php/examples/shop/app/Tinoleaf/Admin/Widgets/DashboardWidgets.php" check="ChartWidget,ChartRange,ChartData,ChartSeries,WidgetContext,WidgetSpan,Color"
use App\Policies\OrderPolicy;
use App\Tinoleaf\Admin\Resources\OrderResource;
use Carbon\CarbonImmutable;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartRange;
use Tinoleaf\Widgets\ChartSeries;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\WidgetContext;

ChartWidget::make('revenue-chart', 'Doanh thu theo ngày')
    ->subtitle('Đơn đã thanh toán theo múi giờ cửa hàng')
    ->bar()
    ->span(WidgetSpan::Full)
    ->money('VND')
    ->yAxis(true)
    ->highlightLast(true)
    ->every(2)
    ->ranges(
        ChartRange::make('7d', '7 ngày'),
        ChartRange::make('14d', '14 ngày'),
        ChartRange::make('30d', '30 ngày'),
    )
    ->defaultRange('14d')
    ->canView([OrderPolicy::class, 'viewAny'])
    ->load(static function (WidgetContext $ctx): ChartData {
        $days = match ($ctx->range) {
            '7d' => 7,
            '30d' => 30,
            default => 14,
        };

        $today = CarbonImmutable::now($ctx->timezone)->startOfDay();
        $start = $today->subDays($days - 1);
        $labels = [];
        $totals = array_fill(0, $days, 0.0);

        for ($i = 0; $i < $days; $i++) {
            $labels[] = $start->addDays($i)->format('d/m');
        }

        $orders = OrderResource::query($ctx->user)
            ->where('status', 'paid')
            ->where('placed_at', '>=', $start)
            ->where('placed_at', '<', $today->addDay())
            ->get();

        $total = 0;
        foreach ($orders as $order) {
            $idx = (int) $start->diffInDays($order->placed_at->timezone($ctx->timezone)->startOfDay());
            if (isset($totals[$idx])) {
                $totals[$idx] += (float) $order->total;
                $total += (int) $order->total;
            }
        }

        return ChartData::make($labels)
            ->summary(number_format($total, 0, ',', '.') . ' đ')
            ->series(ChartSeries::make('Doanh thu', $totals)->color(Color::Success));
    });
```

## Các tuỳ chọn {#tuy-chon}

### `ChartWidget::make` và biến thể hiển thị {#variants}

Khởi tạo widget biểu đồ với `$id` chuẩn slug (duy nhất giữa mọi widget trên panel) và tiêu đề không rỗng. Biến thể mặc định là cột chồng `->bar()`, có thể chuyển sang cột nhóm `->groupedBar()`, biểu đồ đường `->line()` hoặc vùng hero nền tối `->areaHero()`.

```php check="ChartWidget,subtitle,bar,groupedBar,line,areaHero,span,WidgetSpan"
ChartWidget::make('revenue-chart', 'Doanh thu theo ngày')
    ->subtitle('Đơn đã thanh toán theo múi giờ cửa hàng')
    ->bar()
    ->span(WidgetSpan::Main);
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
- widgets/stats-widget | StatsWidget | Ghép hàng thẻ số liệu KPI phía trên biểu đồ.
- widgets/table-widget | TableWidget | Bảng bản ghi mới nhất: nhiều cột thì để cả hàng; chỉ bảng ít cột mới ghép `WidgetSpan::Side` cạnh biểu đồ `WidgetSpan::Main`.
:::
