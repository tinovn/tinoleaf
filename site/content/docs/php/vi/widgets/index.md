---
title: Bảng điều khiển và widget
navTitle: Tổng quan
sectionTitle: Bảng điều khiển và widget
description: Đưa các thẻ số liệu KPI, biểu đồ chuỗi thời gian và bảng bản ghi mới nhất lên trang tổng quan PHP, phân quyền độc lập và cô lập lỗi từng widget.
order: 70
---

Trang tổng quan tại `{path}` hiển thị các widget đăng ký qua `Panel::widget(..)` hoặc `Panel::widgets(..)` theo thứ tự khai báo. Tinoleaf PHP cung cấp ba lớp tạo widget trong namespace `Tinoleaf\Widgets`: `StatsWidget::make` (hàng thẻ chỉ số KPI), `ChartWidget::make` (biểu đồ cột, đường và vùng hero trên `tino-ui`) và `TableWidget::make` (danh sách bản ghi mới nhất của một resource).

:::preview stats

## Thư viện component Widget {#thu-vien-component}

:::gallery widgets

```php file="php/examples/shop/app/Tinoleaf/Admin/Widgets/DashboardWidgets.php" check="StatsWidget,Stat,StatValue,TableWidget,WidgetContext,TextColumn,MoneyColumn,DateColumn,WidgetSpan,Icon,Color"
use App\Models\Category;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use App\Policies\CustomerPolicy;
use App\Policies\OrderPolicy;
use App\Policies\ProductPolicy;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;
use Tinoleaf\Widgets\TableWidget;
use Tinoleaf\Widgets\WidgetContext;

StatsWidget::make('so-lieu')
    ->span(WidgetSpan::Full)
    ->canView(static fn (Authenticatable $user): bool =>
        app(OrderPolicy::class)->viewAny($user)
        && app(CustomerPolicy::class)->viewAny($user)
        && app(ProductPolicy::class)->viewAny($user)
    )
    ->stat(
        Stat::money('Doanh thu tháng', static fn (WidgetContext $ctx): StatValue =>
            StatValue::of((int) OrderResource::query($ctx->user)->sum('total'))
                ->description('so với cùng kỳ tháng trước')
        )->icon(Icon::Coins)->color(Color::Success)
    )
    ->stat(
        Stat::number('Đơn hàng', static fn (WidgetContext $ctx): StatValue =>
            StatValue::of(OrderResource::query($ctx->user)->count())
        )->icon(Icon::Clipboard)->color(Color::Info)
    )
    ->stat(
        Stat::number('Sắp hết hàng', static function (WidgetContext $ctx): StatValue {
            $low = ProductResource::query($ctx->user)->where('stock', '<', 10)->count();
            $value = StatValue::of($low);

            return $low > 0 ? $value->badge('Cần nhập', Color::Warning) : $value;
        })->icon(Icon::Cube)->color(Color::Warning)
    );

TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code')->label('Đơn')->mono(),
    TextColumn::make('customer_id')->label('Khách')->relationship(Customer::class, 'name'),
    MoneyColumn::make('total')->label('Tổng'),
    DateColumn::make('placed_at')->label('Lúc đặt'),
])->title('Đơn mới nhất')->span(WidgetSpan::Full);
```

## Độ rộng bố cục, phân quyền và cô lập lỗi {#bo-cuc-va-co-lap-loi}

- **Độ rộng (`WidgetSpan`):** gọi `->span(WidgetSpan::Full)` (trọn hàng), `WidgetSpan::Main` (hai phần ba chiều ngang) hoặc `WidgetSpan::Side` (một phần ba chiều ngang) trên cả ba loại widget. Ghép `ChartWidget` (`Main`) cạnh `TableWidget` (`Side`) sẽ tự xếp hai cột trên màn hình rộng và rớt một cột ở di động.
- **Phân quyền từng widget (`canView`):** `_schema?page=` ẩn các widget mà người dùng hiện tại không được xem, và `GET {path}/_widgets/{id}` chạy lại đúng closure hoặc cặp `[Policy::class, 'method']` đó (`403`).
- **Cô lập lỗi độc lập:** mỗi widget nạp dữ liệu qua một request `GET {path}/_widgets/{id}` riêng. Khi một widget trả lỗi, Tinoleaf báo cáo lỗi một lần (kèm id widget) và trả mã `500` chung không lộ chi tiết SQL, giữ cho các widget còn lại hiển thị bình thường.

> [!NOTE]
> Truy vấn của widget chạy trực tiếp mỗi lần tải trang tổng quan hoặc khi người dùng đổi khoảng thời gian trên `ChartWidget`; bộ đệm truy vấn nằm trong lộ trình bản tiếp theo.

:::cards
- widgets/stats-widget | Widget số liệu | Tính chỉ số tiền tệ, số lượng, phần trăm kèm chip xu hướng, nhãn màu và múi giờ.
- widgets/chart-widget | Widget biểu đồ | Biểu đồ cột chồng, cột nhóm, đường và vùng hero vẽ thuần `tino-ui`, hỗ trợ đổi khoảng thời gian.
- widgets/table-widget | Widget bảng | Hiển thị 1–100 bản ghi mới nhất của một resource ngay trên bảng điều khiển.
:::
