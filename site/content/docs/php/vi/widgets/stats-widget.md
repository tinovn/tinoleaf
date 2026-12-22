---
title: StatsWidget
navTitle: StatsWidget
groupTitle: Widget
description: Hàng thẻ số liệu KPI trên trang tổng quan PHP với StatsWidget, Stat::money/number/percent, múi giờ WidgetContext và chip xu hướng.
order: 71
---

`StatsWidget::make($id)` vẽ lưới thẻ số liệu KPI (`KpiGrid`) được tính mỗi khi trình duyệt gọi `GET {path}/_widgets/{id}`. Mỗi thẻ chạy closure nhận `WidgetContext` (gồm `$ctx->user` và `$ctx->timezone` kiểu `CarbonTimeZone`) và trả về `StatValue`.

:::showcase widget-stats

## Cách dùng {#cach-dung}

{{php-snippet:dashboard-widgets}}

## Các tuỳ chọn {#tuy-chon}

### `StatsWidget::make` {#make}

Khởi tạo widget số liệu với `$id` chuẩn slug (chữ thường, chữ số và `-`), được `Panel::check()` kiểm trùng lúc khởi động.

```php check="StatsWidget"
StatsWidget::make('tong-quan');
```

### `title` và `span` {#title-and-span}

Đặt tiêu đề hiển thị phía trên lưới thẻ và độ rộng bố cục: `WidgetSpan::Full` (trọn hàng), `WidgetSpan::Main` (2/3) hoặc `WidgetSpan::Side` (1/3).

```php check="StatsWidget,title,span,WidgetSpan"
StatsWidget::make('tong-quan')
    ->title('Tổng quan tháng này')
    ->span(WidgetSpan::Full);
```

### `canView` {#can-view}

Giới hạn người dùng được xem widget bằng closure `fn (Authenticatable $user): bool` hoặc cặp `[Policy::class, 'method']` ngoài quyền `Panel::access`. Widget bị từ chối bị ẩn khỏi `_schema?page=` và trả `403` trên `GET _widgets/{id}`.

```php check="StatsWidget,canView"
StatsWidget::make('tong-quan')->canView([OrderPolicy::class, 'viewAny']);
```

### `stat`, `stats` và `Stat::number`, `Stat::money`, `Stat::percent` {#stat-constructors}

Thêm từng thẻ số liệu bằng `->stat(..)` (hoặc danh sách bằng `->stats([...])`) theo đúng thứ tự khai báo: số lượng (`Stat::number`), tiền tệ đơn vị nhỏ nhất mặc định `'VND'` (`Stat::money`), hoặc phần trăm (`Stat::percent`, ví dụ `2.5` vẽ thành `2,5%`).

```php check="StatsWidget,stat,Stat,number,money,percent,WidgetContext,StatValue,of"
StatsWidget::make('tong-quan')
    ->stat(Stat::money('Doanh thu', static fn (WidgetContext $ctx): StatValue => StatValue::of(128400000)))
    ->stat(Stat::number('Đơn hàng', static fn (WidgetContext $ctx): StatValue => StatValue::of(342)))
    ->stat(Stat::percent('Tỷ lệ huỷ', static fn (WidgetContext $ctx): StatValue => StatValue::of(1.8)));
```

### `Stat::currency` và `Stat::decimals` {#currency-and-decimals}

Đổi mã tiền tệ ISO 4217 trên `Stat::money` và đặt số chữ số thập phân hiển thị.

```php check="Stat,money,currency,decimals,WidgetContext,StatValue,of"
Stat::money('Xuất khẩu', static fn (WidgetContext $ctx): StatValue => StatValue::of(159900))
    ->currency('USD')
    ->decimals(2);
```

### `Stat::icon`, `Stat::color`, `Stat::description` {#stat-appearance}

Gắn ô biểu tượng hai lớp `Icon`, màu nhấn `Color` và dòng chú thích mặc định bên dưới con số.

```php check="Stat,money,icon,color,description,Icon,Color,WidgetContext,StatValue,of"
Stat::money('Doanh thu', static fn (WidgetContext $ctx): StatValue => StatValue::of(128400000))
    ->icon(Icon::Coins)
    ->color(Color::Success)
    ->description('So với tháng trước');
```

### `StatValue::of`, `trend`, `badge`, `description`, `sparkline` {#stat-value}

`StatValue::of` nhận số hữu hạn (`NAN` hoặc `INF` khiến riêng widget đó trả `500`). `->trend(float)` gắn chip phần trăm tăng/giảm (`+12,1%` xanh, âm đỏ, `0,0%` trung tính; `NAN`/`INF` tự bỏ chip); `->badge($label, Color)` ưu tiên cao hơn `->trend(..)`; `->description(..)` ghi đè chú thích của `Stat`; `->sparkline($points)` gắn `2..60` điểm xu hướng hữu hạn vẽ thành đường nhỏ ngay trong thẻ KPI (`< 2` điểm tự lược bỏ, `> 60` điểm hoặc `NAN`/`INF` trả lỗi `500` cô lập).

```php check="StatValue,of,trend,badge,description,sparkline,Color"
$growing = StatValue::of(128400000)->trend(12.1)->sparkline([12500000, 18400000, 15200000, 22100000]);
$alert = StatValue::of(3)->badge('Cần nhập', Color::Warning)->description('Mặt hàng dưới định mức');
```

> [!WARNING]
> `StatsWidget` chạy closure PHP tự do nên **không** tự động đi qua `Resource::query($user)`. Luôn gắn `->canView(..)` và đếm dữ liệu qua `OrderResource::query($ctx->user)` để người dùng bị giới hạn phạm vi không thấy số liệu ngoài quyền.

## Kiểm thử {#kiem-thu}

```php check="Json,StatsData"
$response = $this->actingAs($admin)->getJson('/admin/_widgets/tong-quan')->assertOk();
$payload = Json::decode(StatsData::class, $response->getContent());

$this->actingAs($viewer)->getJson('/admin/_widgets/tong-quan')->assertForbidden();
```

:::cards
- widgets/dashboard-period | Bộ chọn kỳ tổng quan | Đọc `$ctx->period` và dùng `comparePrevious(..)` để hiển thị dòng Kỳ trước.
- widgets/table-widget | TableWidget | Kết hợp hàng thẻ số liệu với bảng bản ghi mới nhất `TableWidget`.
- resources/scoping | Giới hạn phạm vi dòng | Quy tắc đếm dữ liệu qua `Resource::query($user)`.
:::
